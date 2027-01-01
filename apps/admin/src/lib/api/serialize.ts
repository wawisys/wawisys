import type { z } from "zod";
import type {
  Customer,
  CustomerGroup,
  GroupPriceInput,
  GroupPriceListRow,
  ProductImage,
  ProductWithVariants,
} from "@wawisys/db";
import type { PriceTier } from "@wawisys/db/groups";
import { formatContent, formatUnitPrice, variantContent } from "@wawisys/db/catalog";
import { pickWidth } from "@wawisys/media/srcset";
import { env } from "../env";
import type { groupPricesSchema } from "./schemas";

/*
 * Stabile JSON-Form der API (snake_case, Preise in Cent, Zeitstempel ISO 8601). Änderungen hier
 * sind Änderungen am öffentlichen Vertrag – nur Felder ergänzen, nie umbenennen.
 */

type VariantRow = ProductWithVariants["variants"][number];

/** Inhalt als Text („250 g“), null ohne Inhalt */
function contentText(v: VariantRow): string | null {
  const content = variantContent(v.contentAmount, v.contentUnit);
  return content ? formatContent(content) : null;
}

/** Grundpreis als Text („14,95 € / 1 kg“), null ohne Inhalt */
function unitPriceText(v: VariantRow): string | null {
  return formatUnitPrice(v.priceGross, variantContent(v.contentAmount, v.contentUnit));
}

export function productJson(
  product: ProductWithVariants & { categoryName?: string | null },
  stock: Map<string, number>,
  images: ProductImage[],
  /** Staffelpreise für alle Kunden (C14, C16) – Stufen für Gruppen gibt die API nicht heraus */
  tiers: PriceTier[],
) {
  return {
    id: product.id,
    title: product.title,
    slug: product.slug,
    description: product.description,
    brand: product.brand,
    part_numbers: product.partNumbers,
    fits_models: product.fitsModels,
    search_keywords: product.searchKeywords,
    seo_title: product.seoTitle,
    seo_description: product.seoDescription,
    seo_keyword: product.seoKeyword,
    faq: product.seoFaq,
    category: product.categoryName ?? null,
    active: product.active,
    options: product.options,
    tiers: tiers
      .filter((t) => t.percent > 0)
      .map((t) => ({ min_quantity: t.minQuantity, percent: t.percent })),
    variants: product.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      ean: v.ean,
      price_gross: v.priceGross,
      currency: "EUR",
      tax_rate: v.taxRate,
      option_values: v.optionValues,
      stock: stock.get(v.id) ?? 0,
      min_stock: v.minStock,
      weight: v.weight,
      content: contentText(v),
      unit_price: unitPriceText(v),
      tiers: tiers.flatMap((t) =>
        t.prices?.[v.id] === undefined
          ? []
          : [{ min_quantity: t.minQuantity, price_gross: t.prices[v.id]! }],
      ),
    })),
    images: images.map((i) => ({
      id: i.id,
      url: `${env.APP_URL}/media/${i.basePath}-${pickWidth(i, 1280)}.webp`,
      alt: i.alt,
      variant_id: i.variantId,
      width: i.width,
      height: i.height,
    })),
    created_at: product.createdAt.toISOString(),
    updated_at: product.updatedAt.toISOString(),
  };
}

export function customerGroupJson(g: CustomerGroup) {
  return {
    id: g.id,
    name: g.name,
    percent: g.percent,
    show_net: g.showNet,
    created_at: g.createdAt.toISOString(),
    updated_at: g.updatedAt.toISOString(),
  };
}

/** Zeile der Preisliste einer Gruppe; `price_gross` null = kein fester Preis */
export function groupPriceJson(r: GroupPriceListRow) {
  return {
    variant_id: r.variantId,
    sku: r.sku,
    title: r.productTitle,
    list_price_gross: r.listPrice,
    price_gross: r.priceGross,
    tiers: r.tiers.map((t) =>
      "percent" in t
        ? { min_quantity: t.minQuantity, percent: t.percent }
        : { min_quantity: t.minQuantity, price_gross: t.priceGross },
    ),
  };
}

/** Preisliste aus API oder Claude → Eingabe für planGroupPrices */
export function groupPriceRows(
  prices: z.infer<typeof groupPricesSchema>["prices"],
): GroupPriceInput[] {
  return prices.map((p, i) => ({
    line: i + 1,
    sku: p.sku,
    price: p.price_gross,
    tiers: p.tiers?.map((t) =>
      "percent" in t
        ? { minQuantity: t.min_quantity, percent: t.percent }
        : { minQuantity: t.min_quantity, priceGross: t.price_gross },
    ),
  }));
}

export function customerJson(c: Customer) {
  const address = (a: Customer["billingAddress"]) =>
    a
      ? {
          name: a.name,
          company: a.company ?? null,
          street: a.street,
          street2: a.street2 ?? null,
          postal_code: a.postalCode,
          city: a.city,
          country: a.country,
        }
      : null;
  return {
    id: c.id,
    number: c.number,
    email: c.email,
    first_name: c.firstName,
    last_name: c.lastName,
    company: c.company,
    phone: c.phone,
    billing_address: address(c.billingAddress),
    shipping_address: address(c.shippingAddress),
    note: c.note,
    group_id: c.customerGroupId,
    member: c.member,
    created_at: c.createdAt.toISOString(),
    updated_at: c.updatedAt.toISOString(),
  };
}
