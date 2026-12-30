import { z } from "zod";
import {
  BRAND_MAX,
  combinations,
  isValidEan,
  MAX_OPTIONS,
  PART_NUMBER_CHARS,
  PART_NUMBERS_MAX,
  SEARCH_KEYWORDS_MAX,
  splitPartNumbers,
  MAX_VARIANTS,
  normalizeOptions,
  parsePrice,
  parseVariantContent,
  TAX_RATES,
  variantKey,
  type ProductOption,
  type VariantContent,
} from "@wawisys/db/catalog";
import { isValidProductSlug, PRODUCT_SLUG_RULE } from "@wawisys/db/slug";

/*
 * Formular „Artikel“ → Eingabe für saveProduct. Der Client schickt Preise als Text („19,99“);
 * umgerechnet wird nur hier, damit es genau eine Stelle gibt, die Preise deutet.
 */

const variantSchema = z.object({
  id: z.uuid().optional(),
  optionValues: z.record(z.string(), z.string()),
  sku: z.string().trim().min(1, "SKU fehlt.").max(64, "Höchstens 64 Zeichen."),
  ean: z
    .string()
    .trim()
    .refine((v) => v === "" || isValidEan(v), "Keine gültige EAN (Prüfziffer).")
    .transform((v) => (v === "" ? null : v)),
  price: z.string(),
  taxRate: z.coerce.number().refine((v) => (TAX_RATES as readonly number[]).includes(v)),
  /** Versandgewicht in Gramm als Text; leer = Standardgewicht (P1) */
  weight: z
    .string()
    .trim()
    .default("")
    .refine(
      (v) => v === "" || (/^\d{1,7}$/.test(v) && Number(v) <= 1_000_000),
      "Gewicht in ganzen Gramm, höchstens 1.000.000.",
    )
    .transform((v) => (v === "" ? null : Number(v))),
  /** Inhalt für den Grundpreis als Text („250 g“, „0,75 l“); leer = kein Grundpreis */
  content: z.string().trim().max(30, "Höchstens 30 Zeichen.").default(""),
});

/** Mehrzeiliges Feld: je Zeile (oder Komma) ein Eintrag */
const partNumberList = z
  .string()
  .max(5_000)
  .default("")
  .transform(splitPartNumbers)
  .refine((v) => v.length <= PART_NUMBERS_MAX, `Höchstens ${PART_NUMBERS_MAX} Einträge.`)
  .refine(
    (v) => v.every((n) => n.length <= PART_NUMBER_CHARS),
    `Je Eintrag höchstens ${PART_NUMBER_CHARS} Zeichen.`,
  );

export const productPayloadSchema = z.object({
  id: z.uuid().optional(),
  title: z.string().trim().min(2, "Bitte einen Titel angeben.").max(200),
  /** Adresse im Shop; leer = aus dem Titel (neu) bzw. unverändert */
  slug: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || isValidProductSlug(v), PRODUCT_SLUG_RULE)
    .transform((v) => v || null),
  description: z.string().max(20_000),
  brand: z.string().trim().max(BRAND_MAX, `Höchstens ${BRAND_MAX} Zeichen.`).default(""),
  partNumbers: partNumberList,
  fitsModels: partNumberList,
  searchKeywords: z
    .string()
    .trim()
    .max(SEARCH_KEYWORDS_MAX, `Höchstens ${SEARCH_KEYWORDS_MAX} Zeichen.`)
    .default(""),
  categoryId: z.union([z.literal(""), z.uuid()]).transform((v) => (v === "" ? null : v)),
  active: z.boolean(),
  options: z
    .array(z.object({ name: z.string().max(40), values: z.array(z.string().max(60)).max(50) }))
    .max(MAX_OPTIONS),
  variants: z.array(variantSchema).min(1).max(MAX_VARIANTS),
});

export type ProductPayload = z.input<typeof productPayloadSchema>;

export interface ParsedProduct {
  id?: string | undefined;
  title: string;
  slug: string | null;
  description: string;
  brand: string;
  partNumbers: string[];
  fitsModels: string[];
  searchKeywords: string;
  categoryId: string | null;
  active: boolean;
  options: ProductOption[];
  variants: {
    id?: string | undefined;
    optionValues: Record<string, string>;
    sku: string;
    ean: string | null;
    priceGross: number;
    taxRate: number;
    weight: number | null;
    content: VariantContent | null;
  }[];
}

export type FieldErrors = Record<string, string>;

/**
 * Prüft das Formular vollständig. Fehler-Schlüssel wie im Formular: „title“,
 * „variants.2.sku“, „variants.0.price“, „options“.
 */
export function parseProductPayload(
  raw: unknown,
  { smallBusiness }: { smallBusiness: boolean },
): { ok: true; data: ParsedProduct } | { ok: false; errors: FieldErrors } {
  const parsed = productPayloadSchema.safeParse(raw);
  const errors: FieldErrors = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors[issue.path.join(".")] ??= issue.message;
    return { ok: false, errors };
  }
  const data = parsed.data;
  const options = normalizeOptions(data.options);
  const expected = new Set(combinations(options).map((c) => variantKey(c, options)));

  if (expected.size > MAX_VARIANTS) {
    errors.options = `Höchstens ${MAX_VARIANTS} Varianten – bitte weniger Werte.`;
  }
  const seenKeys = new Set<string>();
  const seenSkus = new Map<string, number>();
  const variants: ParsedProduct["variants"] = [];
  data.variants.forEach((v, i) => {
    const key = variantKey(v.optionValues, options);
    // Jede Variante ist eine gültige, eindeutige Kombination; nicht jede Kombination muss
    // angeboten werden (z. B. „M / Rot“ gibt es nicht)
    if (!expected.has(key) || seenKeys.has(key))
      errors.options ??= "Varianten passen nicht zu den Optionen.";
    seenKeys.add(key);
    const skuKey = v.sku.toLowerCase();
    if (seenSkus.has(skuKey)) errors[`variants.${i}.sku`] = "Diese SKU kommt doppelt vor.";
    seenSkus.set(skuKey, i);
    const priceGross = parsePrice(v.price);
    if (priceGross === null) errors[`variants.${i}.price`] = "Preis wie 19,99 eingeben.";
    const content = parseVariantContent(v.content);
    if (content === "invalid")
      errors[`variants.${i}.content`] = "Inhalt wie 250 g, 0,75 l, 1 kg oder 2 m eingeben.";
    // Nur gewählte Optionswerte behalten (keine Schlüssel außerhalb der Optionsgruppen)
    const optionValues = Object.fromEntries(
      options.map((o) => [o.name, v.optionValues[o.name] ?? ""]),
    );
    variants.push({
      id: v.id,
      optionValues,
      sku: v.sku,
      ean: v.ean,
      priceGross: priceGross ?? 0,
      taxRate: smallBusiness ? 0 : v.taxRate,
      weight: v.weight,
      content: content === "invalid" ? null : content,
    });
  });

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      id: data.id,
      title: data.title,
      slug: data.slug,
      description: data.description,
      brand: data.brand,
      partNumbers: data.partNumbers,
      fitsModels: data.fitsModels,
      searchKeywords: data.searchKeywords,
      categoryId: data.categoryId,
      active: data.active,
      options,
      variants,
    },
  };
}
