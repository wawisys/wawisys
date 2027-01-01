import {
  countStorefrontProducts,
  listStorefrontProducts,
  storefrontFacets,
  withTenant,
  type StorefrontSort,
} from "@wawisys/db";
import { db } from "@/lib/db";
import type { Front } from "@/lib/front";
import { shopMember } from "@/lib/portal";
import { clampPage, PAGE_SIZE, pageCount, pageNumber } from "@/lib/paging";
import { FilterSheet, SortSelect } from "./filters";
import { Pagination } from "./pagination";
import { withGroupPrices } from "@/lib/group-prices";
import { ProductGrid } from "./product-card";

export type ListingParams = {
  sort?: string;
  verfuegbar?: string;
  max?: string;
  opt?: string | string[];
  seite?: string | string[];
};

const SORTS: StorefrontSort[] = ["treffer", "neu", "preis-auf", "preis-ab", "name"];

/** Suchparameter → Filter. Optionen als opt=Größe:M (mehrfach). */
export function parseListing(params: ListingParams, search = false) {
  const fallback: StorefrontSort = search ? "treffer" : "neu";
  const options: Record<string, string[]> = {};
  for (const entry of [params.opt ?? []].flat()) {
    const i = entry.indexOf(":");
    if (i <= 0) continue;
    const name = entry.slice(0, i);
    (options[name] ??= []).push(entry.slice(i + 1));
  }
  const max = Number(params.max);
  return {
    sort: SORTS.includes(params.sort as StorefrontSort)
      ? (params.sort as StorefrontSort)
      : fallback,
    inStockOnly: params.verfuegbar === "1",
    maxPrice: Number.isFinite(max) && max > 0 ? Math.round(max * 100) : undefined,
    options,
  };
}

export async function Listing({
  front,
  base,
  path,
  title,
  categoryId,
  promotionId,
  q,
  intro,
  text,
  params,
}: {
  front: Front;
  base: string;
  /** Adresse der Liste ohne base, z. B. /alle */
  path: string;
  title: string;
  categoryId?: string;
  /** Nur Artikel dieser laufenden Rabattaktion (Sprint M20) */
  promotionId?: string;
  /** Suchtext (Seite /suche) */
  q?: string;
  /** Kurze Einleitung unter der Überschrift (Kategorietext, Sprint Q11) – nur auf Seite 1 */
  intro?: string;
  /** Ausführlicher Text unter den Artikeln (Kategorietext, Sprint Q11) – nur auf Seite 1 */
  text?: React.ReactNode;
  params: ListingParams;
}) {
  const filter = parseListing(params, Boolean(q));
  // Mitglied (S8): auch Artikel „nur für Mitglieder“
  const member = Boolean(await shopMember(front));
  const {
    products: listed,
    total,
    page,
    facets,
  } = await withTenant(db, front.shop.tenantId, async (tx) => {
    const where = { ...filter, categoryId, promotionId, member, q };
    const total = await countStorefrontProducts(tx, where);
    const page = clampPage(pageNumber(params.seite), total);
    return {
      total,
      page,
      products: await listStorefrontProducts(tx, {
        ...where,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      }),
      facets: await storefrontFacets(tx, categoryId, member, q, promotionId),
    };
  });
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
            {total === 1 ? "1 Artikel" : `${total} Artikel`}
            {pageCount(total) > 1 ? ` · Seite ${page} von ${pageCount(total)}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <FilterSheet facets={facets} q={q} current={filter} activeCount={activeCount} />
          <SortSelect current={filter.sort} search={Boolean(q)} />
        </div>
      </div>
      {intro && page === 1 ? (
        <p className="max-w-3xl leading-relaxed text-text/90" data-kategorie-einleitung="">
          {intro}
        </p>
      ) : null}
      {products.length > 0 ? (
        <>
          <ProductGrid products={products} base={base} priorityCount={2} />
          <Pagination path={`${base}${path}`} params={params} page={page} total={total} />
        </>
      ) : (
        <p className="py-16 text-center text-muted">
          {q && activeCount === 0
            ? "Nichts gefunden. Versuch es mit Gerät und Bauteil oder nur dem Anfang der Nummer."
            : "Keine Artikel für diese Auswahl."}
        </p>
      )}
      {text && page === 1 ? (
        <section className="max-w-3xl pt-6" data-kategorie-text="">
          {text}
        </section>
      ) : null}
    </div>
  );
}
