"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProduct, parsePrice, saveListingDraft, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { ottoCategoryFor, ottoMessage, publishOttoProduct, setOttoListingActive } from "@/lib/otto";
import { requirePermission } from "@/lib/session";

export interface OttoState {
  error?: string;
  saved?: string;
}

const MAX_VALUE = 500;

const schema = z.object({
  productId: z.uuid(),
  category: z.string().trim().min(1, "Bitte eine OTTO-Kategorie wählen.").max(120),
  brandId: z.string().trim().min(1, "Bitte die Marke aus OTTOs Markenliste wählen.").max(60),
  brandName: z.string().trim().max(120).default(""),
  intent: z.enum(["save", "publish"]).default("save"),
});

const contactSchema = z.object({
  name: z.string().trim().max(100),
  address: z.string().trim().max(300),
  regionCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^([A-Z]{2})?$/, "Land des Herstellers bitte als Kürzel, z. B. DE.")),
  email: z.union([z.literal(""), z.email("Bitte eine gültige E-Mail des Herstellers angeben.")]),
  url: z.union([z.literal(""), z.url("Website des Herstellers bitte mit https:// angeben.")]),
  phone: z.string().trim().max(20, "Telefon des Herstellers: höchstens 20 Zeichen."),
});

/**
 * Kategorie, Marke, Merkmale, Hersteller und Preise für alle Varianten speichern – auf Wunsch
 * gleich bei OTTO einstellen. Merkmale kommen als `attr:<Name>` (Auswahl, auch mehrfach) bzw.
 * `attrm:<Name>` (mehrere Werte mit Komma), Preise als `price:<Varianten-ID>`.
 */
export async function saveOttoAction(_prev: OttoState, form: FormData): Promise<OttoState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = schema.safeParse({
    productId: form.get("productId"),
    category: form.get("category") ?? "",
    brandId: form.get("brandId") ?? "",
    brandName: form.get("brandName") ?? "",
    intent: form.get("intent") ?? "save",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const input = parsed.data;
  const maker = contactSchema.safeParse({
    name: form.get("makerName") ?? "",
    address: form.get("makerAddress") ?? "",
    regionCode: form.get("makerRegion") ?? "",
    email: form.get("makerEmail") ?? "",
    url: form.get("makerUrl") ?? "",
    phone: form.get("makerPhone") ?? "",
  });
  if (!maker.success) return { error: maker.error.issues[0]!.message };
  if (maker.data.name && (!maker.data.address || (!maker.data.email && !maker.data.url)))
    return { error: "Für den Hersteller braucht OTTO Anschrift und E-Mail oder Website." };

  const aspects: Record<string, string[]> = {};
  for (const key of new Set(form.keys())) {
    const single = key.startsWith("attr:");
    if (!single && !key.startsWith("attrm:")) continue;
    const name = key.slice(single ? 5 : 6).slice(0, 120);
    const raw = form.getAll(key).map(String);
    const values = (single ? raw : raw.flatMap((v) => v.split(",")))
      .map((v) => v.trim().slice(0, MAX_VALUE))
      .filter(Boolean);
    if (name && values.length > 0) aspects[name] = values;
  }

  let category;
  try {
    category = await ottoCategoryFor(tenant.tenantId, input.category);
  } catch (error) {
    return { error: ottoMessage(error) };
  }
  if (!category) return { error: `OTTO kennt die Kategorie „${input.category}“ nicht.` };

  const product = await withTenant(db, tenant.tenantId, (tx) => getProduct(tx, input.productId));
  if (!product) return { error: "Artikel nicht gefunden." };
  const prices = new Map<string, number | null>();
  for (const v of product.variants) {
    const text = String(form.get(`price:${v.id}`) ?? "").trim();
    const price = text ? parsePrice(text) : null;
    if (text && (price === null || price <= 0))
      return { error: "Preis bitte als Betrag, z. B. 12,90 – oder leer für den Shop-Preis." };
    prices.set(v.id, price);
  }
  await withTenant(db, tenant.tenantId, async (tx) => {
    for (const v of product.variants)
      await saveListingDraft(tx, tenant.tenantId, {
        channel: "otto",
        variantId: v.id,
        categoryId: input.category,
        categoryName: category.group,
        price: prices.get(v.id) ?? null,
        aspects,
        details: {
          brandId: input.brandId,
          brandName: input.brandName,
          safety: maker.data.name ? { ...maker.data, role: "MANUFACTURER" } : null,
        },
      });
  });
  const page = `/artikel/${input.productId}/otto`;
  if (input.intent === "save") {
    revalidatePath(page);
    return { saved: "Gespeichert." };
  }
  const outcome = await publishOttoProduct(tenant.tenantId, input.productId);
  revalidatePath(page);
  return outcome.ok ? { saved: outcome.message } : { error: outcome.error };
}

/** Eine Variante bei OTTO abschalten oder wieder anbieten */
export async function toggleOttoAction(_prev: OttoState, form: FormData): Promise<OttoState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = z
    .object({ productId: z.uuid(), variantId: z.uuid(), active: z.enum(["0", "1"]) })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Unbekannte Variante." };
  const outcome = await setOttoListingActive(
    tenant.tenantId,
    parsed.data.variantId,
    parsed.data.active === "1",
  );
  revalidatePath(`/artikel/${parsed.data.productId}/otto`);
  return outcome.ok ? { saved: outcome.message } : { error: outcome.error };
}
