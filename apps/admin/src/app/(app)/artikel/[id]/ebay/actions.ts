"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  getProduct,
  listListings,
  parseAspects,
  parsePrice,
  saveListingDraft,
  updateListingDetails,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import {
  endEbayGroup,
  endEbayListing,
  endEbaySingles,
  publishEbayGroup,
  publishEbayListing,
} from "@/lib/ebay";
import { requirePermission } from "@/lib/session";

export interface ListingState {
  error?: string;
  saved?: string;
}

const schema = z.object({
  productId: z.uuid(),
  variantId: z.uuid(),
  categoryId: z
    .string()
    .trim()
    .regex(/^\d{1,12}$/, "Bitte eine eBay-Kategorie wählen (Nummer der Kategorie)."),
  categoryName: z.string().trim().max(300).default(""),
  price: z.string().trim().max(20).default(""),
  aspects: z.string().max(5000).default(""),
  intent: z.enum(["save", "publish"]).default("save"),
});

/** Kategorie, Preis und Merkmale speichern – auf Wunsch gleich bei eBay einstellen */
export async function saveListingAction(
  _prev: ListingState,
  form: FormData,
): Promise<ListingState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const input = parsed.data;
  const price = input.price ? parsePrice(input.price) : null;
  if (input.price && (price === null || price <= 0))
    return { error: "Preis bitte als Betrag, z. B. 12,90 – oder leer für den Shop-Preis." };
  const aspects = parseAspects(input.aspects);
  if (typeof aspects === "string") return { error: `Merkmale: ${aspects}` };
  await withTenant(db, tenant.tenantId, (tx) =>
    saveListingDraft(tx, tenant.tenantId, {
      channel: "ebay",
      variantId: input.variantId,
      categoryId: input.categoryId,
      categoryName: input.categoryName,
      price,
      aspects,
    }),
  );
  const page = `/artikel/${input.productId}/ebay`;
  if (input.intent === "save") {
    revalidatePath(page);
    return { saved: "Gespeichert." };
  }
  const outcome = await publishEbayListing(tenant.tenantId, input.variantId);
  revalidatePath(page);
  return outcome.ok ? { saved: "Bei eBay eingestellt." } : { error: outcome.error };
}

export async function endListingAction(_prev: ListingState, form: FormData): Promise<ListingState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = z
    .object({ productId: z.uuid(), variantId: z.uuid() })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Unbekannte Variante." };
  const outcome = await endEbayListing(tenant.tenantId, parsed.data.variantId);
  revalidatePath(`/artikel/${parsed.data.productId}/ebay`);
  return outcome.ok ? { saved: "Angebot bei eBay beendet." } : { error: outcome.error };
}

const groupSchema = z.object({
  productId: z.uuid(),
  categoryId: z
    .string()
    .trim()
    .regex(/^\d{1,12}$/, "Bitte eine eBay-Kategorie wählen (Nummer der Kategorie)."),
  categoryName: z.string().trim().max(300).default(""),
  aspects: z.string().max(5000).default(""),
  intent: z.enum(["save", "publish"]).default("save"),
  variantIds: z.array(z.uuid()).max(500),
});

/**
 * Variantengruppe: Kategorie und Merkmale für den ganzen Artikel, Preis und Auswahl je Variante
 * speichern – auf Wunsch gleich bei eBay einstellen bzw. aktualisieren.
 */
export async function saveGroupAction(_prev: ListingState, form: FormData): Promise<ListingState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = groupSchema.safeParse({
    ...Object.fromEntries(form),
    variantIds: form.getAll("variantIds"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const input = parsed.data;
  const aspects = parseAspects(input.aspects);
  if (typeof aspects === "string") return { error: `Merkmale: ${aspects}` };
  const prices = new Map<string, number | null>();
  for (const id of input.variantIds) {
    const text = String(form.get(`price:${id}`) ?? "").trim();
    const price = text ? parsePrice(text) : null;
    if (text && (price === null || price <= 0))
      return { error: "Preis bitte als Betrag, z. B. 12,90 – oder leer für den Shop-Preis." };
    prices.set(id, price);
  }
  if (input.variantIds.length === 0) return { error: "Bitte mindestens eine Variante anhaken." };
  const known = await withTenant(db, tenant.tenantId, async (tx) => {
    const product = await getProduct(tx, input.productId);
    if (!product) return false;
    const ids = new Set(product.variants.map((v) => v.id));
    if (!input.variantIds.every((id) => ids.has(id))) return false;
    for (const id of input.variantIds) {
      const row = await saveListingDraft(tx, tenant.tenantId, {
        channel: "ebay",
        variantId: id,
        categoryId: input.categoryId,
        categoryName: input.categoryName,
        price: prices.get(id) ?? null,
        aspects,
      });
      await updateListingDetails(tx, row.id, { groupKey: product.id });
    }
    // Abgewählte Entwürfe verlassen die Gruppe gleich; aktive erst beim Aktualisieren bei eBay
    for (const row of await listListings(tx, "ebay", { productId: product.id }))
      if (
        row.details.groupKey &&
        !input.variantIds.includes(row.variantId) &&
        row.status !== "active"
      )
        await updateListingDetails(tx, row.id, { groupKey: null });
    return true;
  });
  if (!known) return { error: "Artikel oder Variante nicht gefunden. Bitte die Seite neu laden." };
  const page = `/artikel/${input.productId}/ebay`;
  if (input.intent === "save") {
    revalidatePath(page);
    return { saved: "Gespeichert." };
  }
  const outcome = await publishEbayGroup(tenant.tenantId, input.productId, input.variantIds);
  revalidatePath(page);
  return outcome.ok
    ? { saved: "Als Variantengruppe bei eBay eingestellt." }
    : { error: outcome.error };
}

export async function endGroupAction(_prev: ListingState, form: FormData): Promise<ListingState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = z.object({ productId: z.uuid() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Unbekannter Artikel." };
  const outcome = await endEbayGroup(tenant.tenantId, parsed.data.productId);
  revalidatePath(`/artikel/${parsed.data.productId}/ebay`);
  return outcome.ok ? { saved: "Angebot bei eBay beendet." } : { error: outcome.error };
}

/**
 * Laufende Einzelangebote beenden, damit der Artikel als Gruppe neu eingestellt werden kann.
 * Kategorie und Merkmale der ersten Variante werden für die Gruppe übernommen.
 */
export async function convertToGroupAction(
  _prev: ListingState,
  form: FormData,
): Promise<ListingState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = z.object({ productId: z.uuid() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Unbekannter Artikel." };
  const { productId } = parsed.data;
  const error = await endEbaySingles(tenant.tenantId, productId);
  if (error) {
    revalidatePath(`/artikel/${productId}/ebay`);
    return { error };
  }
  // Varianten mit Einzelangebot bilden die Gruppe; ihre Kategorie und Merkmale gelten weiter
  const variantIds = await withTenant(db, tenant.tenantId, async (tx) => {
    const rows = await listListings(tx, "ebay", { productId });
    const first = rows[0];
    for (const row of rows) {
      if (first)
        await saveListingDraft(tx, tenant.tenantId, {
          channel: "ebay",
          variantId: row.variantId,
          categoryId: first.categoryId,
          categoryName: first.categoryName,
          price: row.price,
          aspects: first.aspects,
        });
      await updateListingDetails(tx, row.id, { groupKey: productId });
    }
    return rows.map((r) => r.variantId);
  });
  const outcome = await publishEbayGroup(tenant.tenantId, productId, variantIds);
  revalidatePath(`/artikel/${productId}/ebay`);
  // Der Knopf verschwindet mit den Einzelangeboten – die Meldung kommt über die Adresse; einen
  // Fehler der Gruppe zeigt die Seite an der Gruppe selbst
  redirect(`/artikel/${productId}/ebay?umgestellt=${outcome.ok ? "1" : "0"}`);
}
