import type { Customer, ProductImage, ProductWithVariants } from "@wawisys/db";
import { pickWidth } from "@wawisys/media/srcset";
import { env } from "../env";

/*
 * Stabile JSON-Form der API (snake_case, Preise in Cent, Zeitstempel ISO 8601). Änderungen hier
 * sind Änderungen am öffentlichen Vertrag – nur Felder ergänzen, nie umbenennen.
 */

export function productJson(
  product: ProductWithVariants & { categoryName?: string | null },
  stock: Map<string, number>,
  images: ProductImage[],
) {
  return {
    id: product.id,
    title: product.title,
    slug: product.slug,
    description: product.description,
    category: product.categoryName ?? null,
    active: product.active,
    options: product.options,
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
    member: c.member,
    created_at: c.createdAt.toISOString(),
    updated_at: c.updatedAt.toISOString(),
  };
}
