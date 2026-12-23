import {
  listStorefrontProducts,
  storefrontFacets,
  withTenant,
  type StorefrontSort,
} from "@wawisys/db";
import { db } from "@/lib/db";
import type { Front } from "@/lib/front";
import { shopMember } from "@/lib/portal";
import { FilterSheet, SortSelect } from "./filters";
import { withGroupPrices } from "@/lib/group-prices";
import { ProductGrid } from "./product-card";

export type ListingParams = {
  sort?: string;
  verfuegbar?: string;
  max?: string;
  opt?: string | string[];
};

const SORTS: StorefrontSort[] = ["neu", "preis-auf", "preis-ab", "name"];

/** Suchparameter → Filter. Optionen als opt=Größe:M (mehrfach). */
export function parseListing(params: ListingParams) {
  const options: Record<string, string[]> = {};
  for (const entry of [params.opt ?? []].flat()) {
    const i = entry.indexOf(":");
    if (i <= 0) continue;
    const name = entry.slice(0, i);
    (options[name] ??= []).push(entry.slice(i + 1));
  }
  const max = Number(params.max);
  return {
    sort: SORTS.includes(params.sort as StorefrontSort) ? (params.sort as StorefrontSort) : "neu",
    inStockOnly: params.verfuegbar === "1",
    maxPrice: Number.isFinite(max) && max > 0 ? Math.round(max * 100) : undefined,
    options,
  };
}

export async function Listing({
  front,
  base,
  title,
  categoryId,
  params,
}: {
  front: Front;
  base: string;
  title: string;
  categoryId?: string;
  params: ListingParams;
}) {
  const filter = parseListing(params);
  // Mitglied (S8): auch Artikel „nur für Mitglieder“
  const member = Boolean(await shopMember(front));
  const { products: listed, facets } = await withTenant(db, front.shop.tenantId, async (tx) => ({
    products: await listStorefrontProducts(tx, { ...filter, categoryId, member }),
    facets: await storefrontFacets(tx, categoryId, member),
  }));
  // B2B-Preise (C12): Gruppenpreise nach der Abfrage
  const products = await withGroupPrices(front, listed);
  const activeCount =
    Object.values(filter.options).reduce((n, v) => n + v.length, 0) +
    (filter.inStockOnly ? 1 : 0) +
    (filter.maxPrice ? 1 : 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted">
            {products.length === 1 ? "1 Artikel" : `${products.length} Artikel`}
          </p>
        </div>
        <div className="flex gap-2">
          <FilterSheet facets={facets} current={filter} activeCount={activeCount} />
          <SortSelect current={filter.sort} />
        </div>
      </div>
      {products.length > 0 ? (
        <ProductGrid products={products} base={base} priorityCount={2} />
      ) : (
        <p className="py-16 text-center text-muted">Keine Artikel für diese Auswahl.</p>
      )}
    </div>
  );
}
