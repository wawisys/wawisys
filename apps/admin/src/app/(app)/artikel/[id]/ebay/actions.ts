"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseAspects, parsePrice, saveListingDraft, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { endEbayListing, publishEbayListing } from "@/lib/ebay";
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
