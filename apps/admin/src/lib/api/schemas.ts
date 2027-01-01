import { z } from "zod";
import {
  isValidEan,
  parseVariantContent,
  BRAND_MAX,
  PART_NUMBER_CHARS,
  PART_NUMBERS_MAX,
  SEARCH_KEYWORDS_MAX,
  splitPartNumbers,
  type VariantContent,
} from "@wawisys/db/catalog";
import { SEO_LIMITS } from "@wawisys/db/seo";
import { isValidProductSlug, PRODUCT_SLUG_RULE } from "@wawisys/db/slug";
import {
  GROUP_PERCENT_MAX,
  TIER_MAX_COUNT,
  TIER_MAX_QUANTITY,
  TIER_MIN_QUANTITY,
} from "@wawisys/db/groups";
import type { ImportGroup } from "@wawisys/import";
import { seoFaqSchema } from "../seo-faq";

const tierQuantity = z
  .number()
  .int()
  .min(TIER_MIN_QUANTITY)
  .max(TIER_MAX_QUANTITY)
  .describe("Ab dieser Menge, alle Varianten des Artikels zusammen");

/** Jede Menge nur einmal, höchstens TIER_MAX_COUNT Stufen */
const tierList = <T extends { min_quantity: number }>(item: z.ZodType<T>) =>
  z
    .array(item)
    .max(TIER_MAX_COUNT)
    .refine((list) => new Set(list.map((t) => t.min_quantity)).size === list.length, {
      message: "Jede Menge darf nur einmal vorkommen.",
    })
    .optional();

/* Eingaben der REST-API (snake_case wie die Antworten). */

const sku = z.string().trim().min(1).max(64);

const partNumberList = z
  .array(z.string().trim().min(1).max(PART_NUMBER_CHARS))
  .max(PART_NUMBERS_MAX)
  .transform((list) => splitPartNumbers(list.join("\n")))
  .optional();

export const productUpsertSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  /** Adresse im Shop hinter /produkt/; ändert sie sich, leitet die alte weiter */
  slug: z
    .string()
    .trim()
    .refine(isValidProductSlug, PRODUCT_SLUG_RULE)
    .optional()
    .describe("Adresse im Shop hinter /produkt/; ohne Angabe aus dem Titel bzw. unverändert"),
  description: z.string().max(20_000).optional(),
  brand: z
    .string()
    .trim()
    .max(BRAND_MAX)
    .optional()
    .describe("Marke des Herstellers für Suchmaschinen und Produktfeeds; leer = entfernen"),
  part_numbers: partNumberList.describe(
    "Herstellernummern (OE- und Vergleichsnummern), sichtbar und suchbar; [] = entfernen",
  ),
  fits_models: partNumberList.describe(
    "Modelle und Typnummern der passenden Geräte, sichtbar und suchbar; [] = entfernen",
  ),
  search_keywords: z
    .string()
    .trim()
    .max(SEARCH_KEYWORDS_MAX)
    .optional()
    .describe("Weitere Suchwörter für die Shopsuche, nicht sichtbar; leer = entfernen"),
  seo_title: z
    .string()
    .trim()
    .max(SEO_LIMITS.titleChars)
    .optional()
    .describe("SEO-Titel, empfohlen bis 60 Zeichen; leer = Artikeltitel mit Shopname"),
  seo_description: z
    .string()
    .trim()
    .max(SEO_LIMITS.descriptionChars)
    .optional()
    .describe("Meta-Beschreibung, empfohlen bis 160 Zeichen; leer = aus der Beschreibung"),
  seo_keyword: z
    .string()
    .trim()
    .max(SEO_LIMITS.keywordChars)
    .optional()
    .describe("Hauptkeyword für die SEO-Prüfung, je Seite ein eigenes; leer = entfernen"),
  faq: seoFaqSchema
    .optional()
    .describe(
      "Häufige Fragen mit Antworten: [{ q, a }], sichtbar unter dem Artikel; ersetzt die Liste, [] = entfernen",
    ),
  category: z.string().trim().min(1).max(80).nullable().optional(),
  active: z.boolean().optional(),
  tiers: tierList(
    z.object({
      min_quantity: tierQuantity,
      percent: z.number().int().min(1).max(GROUP_PERCENT_MAX),
    }),
  ).describe(
    "Staffelpreise für alle Kunden in Prozent, gelten für alle Varianten; ersetzt die Liste, [] = entfernen",
  ),
  variants: z
    .array(
      z.object({
        sku,
        ean: z.string().trim().refine(isValidEan, "Keine gültige EAN.").nullable().optional(),
        price_gross: z.number().int().min(0).max(100_000_000).optional(),
        tax_rate: z.union([z.literal(19), z.literal(7), z.literal(0)]).optional(),
        option_values: z
          .record(z.string().trim().min(1).max(40), z.string().trim().min(1).max(60))
          .optional(),
        stock: z.number().int().min(0).max(10_000_000).optional(),
        min_stock: z.number().int().min(0).max(10_000_000).nullable().optional(),
        /** Versandgewicht in Gramm */
        weight: z.number().int().min(0).max(1_000_000).optional(),
        /** Inhalt für den Grundpreis, z. B. „250 g“ oder „0,75 l“ (KI Automat Sprint 1) */
        content: z
          .string()
          .trim()
          .max(30)
          .refine(
            (v) => parseVariantContent(v) !== "invalid",
            "Inhalt wie 250 g, 0,75 l oder 1 kg angeben.",
          )
          .optional(),
        tiers: tierList(
          z.object({
            min_quantity: tierQuantity,
            price_gross: z.number().int().min(1).max(100_000_000),
          }),
        ).describe(
          "Feste Staffelpreise dieser Variante für alle Kunden (Cent brutto je Stück, unter price_gross); ersetzt die Liste, [] = entfernen",
        ),
      }),
    )
    .min(1)
    .max(100),
});

/**
 * Body → Import-Gruppe: Anlegen oder Aktualisieren läuft über dieselbe Logik wie der CSV-Import
 * (Abgleich per SKU, Optionen zusammenführen, Bestand als Zielwert ins Journal).
 */
export function toImportGroup(body: z.infer<typeof productUpsertSchema>): ImportGroup {
  const options: { name: string; values: string[] }[] = [];
  for (const v of body.variants) {
    for (const [name, value] of Object.entries(v.option_values ?? {})) {
      let option = options.find((o) => o.name === name);
      if (!option) options.push((option = { name, values: [] }));
      if (!option.values.includes(value)) option.values.push(value);
    }
  }
  return {
    key: body.title ?? body.variants[0]!.sku,
    line: 0,
    title: body.title ?? null,
    ...(body.slug ? { slug: body.slug, slugExact: true } : {}),
    description: body.description ?? null,
    brand: body.brand,
    partNumbers: body.part_numbers,
    fitsModels: body.fits_models,
    searchKeywords: body.search_keywords,
    seoTitle: body.seo_title,
    seoDescription: body.seo_description,
    seoKeyword: body.seo_keyword,
    category: body.category ?? null,
    active: body.active ?? null,
    tiers: body.tiers?.map((t) => ({ minQuantity: t.min_quantity, percent: t.percent })),
    options,
    variants: body.variants.map((v, i) => ({
      line: i,
      sku: v.sku,
      ean: v.ean ?? null,
      priceGross: v.price_gross ?? null,
      taxRate: v.tax_rate ?? null,
      optionValues: v.option_values ?? {},
      stock: v.stock ?? null,
      weight: v.weight ?? null,
      ...(v.content === undefined
        ? {}
        : // Leer = Inhalt entfernen; ungültig hat das Schema schon abgelehnt
          { content: parseVariantContent(v.content) as VariantContent | null }),
      minStock: v.min_stock ?? null,
      tiers: v.tiers?.map((t) => ({ minQuantity: t.min_quantity, priceGross: t.price_gross })),
    })),
  };
}

export const stockMovementSchema = z
  .object({
    sku: sku.optional(),
    variant_id: z.uuid().optional(),
    quantity: z
      .number()
      .int()
      .refine((n) => n !== 0, "Menge darf nicht 0 sein."),
    reason: z.enum(["receipt", "correction", "shrinkage"]),
    note: z.string().max(200).optional(),
    /** Lager per ID oder Name; ohne Angabe das Standard-Lager */
    warehouse: z.string().trim().min(1).max(60).optional(),
  })
  .refine((b) => b.sku || b.variant_id, { message: "sku oder variant_id angeben.", path: ["sku"] })
  .refine(
    (b) =>
      b.reason === "receipt" ? b.quantity > 0 : b.reason === "shrinkage" ? b.quantity < 0 : true,
    {
      message: "receipt braucht eine positive, shrinkage eine negative Menge.",
      path: ["quantity"],
    },
  );

const addressSchema = z.object({
  name: z.string().trim().max(120),
  company: z.string().trim().max(120).nullable().optional(),
  street: z.string().trim().min(1).max(120),
  street2: z.string().trim().max(120).nullable().optional(),
  postal_code: z.string().trim().min(2).max(10),
  city: z.string().trim().min(1).max(80),
  country: z.string().trim().toUpperCase().length(2),
});

export function toAddress(a: z.infer<typeof addressSchema> | null | undefined) {
  if (!a) return null;
  return {
    name: a.name,
    ...(a.company ? { company: a.company } : {}),
    street: a.street,
    ...(a.street2 ? { street2: a.street2 } : {}),
    postalCode: a.postal_code,
    city: a.city,
    country: a.country,
  };
}

export const customerSchema = z.object({
  email: z
    .email()
    .transform((v) => v.toLowerCase())
    .nullable()
    .optional(),
  first_name: z.string().trim().max(80).optional(),
  last_name: z.string().trim().max(80).optional(),
  company: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  billing_address: addressSchema.nullable().optional(),
  shipping_address: addressSchema.nullable().optional(),
  note: z.string().max(2000).optional(),
  group_id: z.uuid().nullable().optional().describe("Kundengruppe (B2B-Preise); null = keine"),
});

/** Kundengruppe anlegen oder ändern (Sprint C17) */
export const customerGroupSchema = z.object({
  name: z.string().trim().min(1).max(60),
  percent: z.number().int().min(0).max(GROUP_PERCENT_MAX).default(0),
  show_net: z.boolean().default(false),
});
export const customerGroupPatchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  percent: z.number().int().min(0).max(GROUP_PERCENT_MAX).optional(),
  show_net: z.boolean().optional(),
});

/** Preisliste einer Gruppe: nur genannte Artikel und Felder ändern sich */
export const groupPricesSchema = z.object({
  prices: z
    .array(
      z.object({
        sku,
        price_gross: z.number().int().min(1).max(100_000_000).nullable().optional(),
        tiers: z
          .array(
            z.union([
              z.strictObject({
                min_quantity: tierQuantity,
                price_gross: z.number().int().min(1).max(100_000_000),
              }),
              z.strictObject({
                min_quantity: tierQuantity,
                percent: z.number().int().min(1).max(GROUP_PERCENT_MAX),
              }),
            ]),
          )
          .max(TIER_MAX_COUNT)
          .refine(
            (list) =>
              new Set(list.map((t) => `${t.min_quantity}:${"percent" in t}`)).size === list.length,
            { message: "Jede Menge darf nur einmal vorkommen." },
          )
          .optional(),
      }),
    )
    .min(1)
    .max(1000),
});

export function zodDetails(error: z.ZodError) {
  return error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
}
