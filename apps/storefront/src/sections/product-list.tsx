import Link from "next/link";
import {
  countStorefrontProducts,
  listingTraits,
  listStorefrontProducts,
  withTenant,
} from "@wawisys/db";
import { productListSection, settingsOf } from "@wawisys/db/sections";
import { FilterSelect, SortSelect } from "@/components/filters";
import { SectionTitle } from "@/components/home/parts";
import { parseListing } from "@/components/listing";
import { Pagination } from "@/components/pagination";
import { ProductGrid } from "@/components/product-card";
import { db } from "@/lib/db";
import { withGroupPrices } from "@/lib/group-prices";
import { listingChoices } from "@/lib/listing-choices";
import { clampPage, pageHref, pageNumber } from "@/lib/paging";
import { shopCategories } from "./data";
import type { ListingPage, Renderer } from "./types";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** Artikelliste (W7): alle Artikel einer Marke oder Kategorie mit Filtern darüber */
export const renderProductList: Renderer<"product-list"> = async (
  section,
  { front, base, member, priority, listing },
) => {
  const s = settingsOf(productListSection, section);
  const tenantId = front.shop.tenantId;
  const brand = s.option.trim() ? s.optionValue.trim() : "";
  const all = {
    member,
    ...(brand ? { options: { [s.option.trim()]: [brand] } } : {}),
    ...(s.category ? { categoryId: s.category } : {}),
  };
  const params = listing?.params ?? {};
  const { sort } = parseListing({ ...(one(params.sort) ? { sort: one(params.sort)! } : {}) });
  const traits = await withTenant(db, tenantId, (tx) => listingTraits(tx, all));
  if (traits.length === 0) return null;

  // Nur Werte, die es hier gibt – alte oder falsche Adressen zeigen einfach alles
  const model = s.models ? one(params.modell) : undefined;
  const slug = s.categories ? one(params.teil) : undefined;
  const selected = {
    model: traits.some((t) => model && t.models.includes(model)) ? model : undefined,
    category: traits.some((t) => slug && t.category?.slug === slug) ? slug : undefined,
  };
  const choices = listingChoices(traits, selected, brand);
  const categoryId = selected.category
    ? (await shopCategories(tenantId, member)).find((c) => c.slug === selected.category)?.id
    : undefined;
  const where = {
    ...all,
    ...(categoryId ? { categoryId } : {}),
    model: selected.model,
    sort,
  };
  const { total, page, products } = await withTenant(db, tenantId, async (tx) => {
    const total = await countStorefrontProducts(tx, where);
    const page = clampPage(pageNumber(params.seite), total, s.count);
    return {
      total,
      page,
      products: await listStorefrontProducts(tx, {
        ...where,
        limit: s.count,
        offset: (page - 1) * s.count,
      }),
    };
  });
  // Ein einziger Wert filtert nichts
  const showModels = s.models && (choices.models.length > 1 || Boolean(selected.model));
  const showCategories =
    s.categories && !s.category && (choices.categories.length > 1 || Boolean(selected.category));
  const filtered = Boolean(selected.model ?? selected.category);
  const shown = await withGroupPrices(front, products);
  // Auswahl auf gültige Werte begrenzt, sonst nähme jeder Link alte Werte mit
  const current: ListingPage | undefined = listing && {
    path: listing.path,
    params: { ...params, modell: selected.model, teil: selected.category },
  };

  return (
    <section id={section.id} data-wws="artikelliste" className="scroll-mt-24 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {s.title ? <SectionTitle>{s.title}</SectionTitle> : null}
          <p className="text-sm text-muted" aria-live="polite">
            {total === 1 ? "1 Artikel" : `${total} Artikel`}
          </p>
        </div>
        {current ? <SortSelect current={sort} /> : null}
      </div>
      {current && (showModels || showCategories) ? (
        <div className="space-y-2 rounded-card border border-border bg-surface p-4">
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {showModels ? (
              <FilterSelect
                label={s.modelsLabel || "Modell"}
                param="modell"
                choices={choices.models}
                selected={selected.model}
              />
            ) : null}
            {showCategories ? (
              <FilterSelect
                label={s.categoriesLabel || "Kategorie"}
                param="teil"
                choices={choices.categories}
                selected={selected.category}
              />
            ) : null}
          </div>
          {filtered ? (
            <Link
              href={pageHref(
                current.path,
                { ...current.params, modell: undefined, teil: undefined },
                1,
              )}
              scroll={false}
              prefetch={false}
              className="inline-flex min-h-11 items-center text-sm text-brand underline"
            >
              Filter zurücksetzen
            </Link>
          ) : null}
        </div>
      ) : null}
      {shown.length > 0 ? (
        <ProductGrid products={shown} base={base} priorityCount={priority ? 2 : 0} />
      ) : (
        <p className="py-16 text-center text-muted">Keine Artikel für diese Auswahl.</p>
      )}
      {current ? (
        <Pagination
          path={current.path}
          params={current.params}
          page={page}
          total={total}
          size={s.count}
          anchor={`#${section.id}`}
        />
      ) : null}
    </section>
  );
};
