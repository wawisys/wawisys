"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parsePrice, saveListingDraft, withTenant } from "@wawisys/db";
import {
  amazonMessage,
  amazonProductFor,
  endAmazonListing,
  publishAmazonListing,
} from "@/lib/amazon";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export interface ListingState {
  error?: string;
  saved?: string;
}

const schema = z.object({
  productId: z.uuid(),
  variantId: z.uuid(),
  asin: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(
      z
        .string()
        .regex(/^[A-Z0-9]{10}$/, "Bitte die ASIN des Amazon-Produkts angeben (10 Zeichen)."),
    ),
  price: z.string().trim().max(20).default(""),
  intent: z.enum(["save", "publish"]).default("save"),
});

/** ASIN und Preis speichern – auf Wunsch gleich bei Amazon einstellen */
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
  let title: string;
  try {
    const product = await amazonProductFor(tenant.tenantId, input.asin);
    if (!product) return { error: `Amazon.de kennt die ASIN ${input.asin} nicht.` };
    title = product.title;
  } catch (error) {
    return { error: amazonMessage(error) };
  }
  await withTenant(db, tenant.tenantId, (tx) =>
    saveListingDraft(tx, tenant.tenantId, {
      channel: "amazon",
      variantId: input.variantId,
      categoryId: input.asin,
      categoryName: title,
      price,
      aspects: {},
    }),
  );
  const page = `/artikel/${input.productId}/amazon`;
  if (input.intent === "save") {
    revalidatePath(page);
    return { saved: "Gespeichert." };
  }
  const outcome = await publishAmazonListing(tenant.tenantId, input.variantId);
  revalidatePath(page);
  return outcome.ok
    ? { saved: "An Amazon übertragen. Amazon prüft das Angebot noch – meist in wenigen Minuten." }
    : { error: outcome.error };
}

export async function endListingAction(_prev: ListingState, form: FormData): Promise<ListingState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = z
    .object({ productId: z.uuid(), variantId: z.uuid() })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Unbekannte Variante." };
  const outcome = await endAmazonListing(tenant.tenantId, parsed.data.variantId);
  revalidatePath(`/artikel/${parsed.data.productId}/amazon`);
  return outcome.ok ? { saved: "Angebot bei Amazon gelöscht." } : { error: outcome.error };
}
