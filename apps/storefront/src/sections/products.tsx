import Link from "next/link";
import { listStorefrontProducts, withTenant } from "@wawisys/db";
import {
  blocksOf,
  boxTilesSection,
  productGridSection,
  settingsOf,
  showcaseSection,
} from "@wawisys/db/sections";
import { Badge, SectionTitle, surface } from "@/components/home/parts";
import { Latest, MoreLink, SECTION_HEAD } from "@/components/home/sections";
import { Picture } from "@/components/picture";
import { Price } from "@/components/price";
import { ProductCard } from "@/components/product-card";
import { db } from "@/lib/db";
import { withGroupPrices } from "@/lib/group-prices";
import { newestProducts, pickedProducts, shopCategories } from "./data";
import type { Renderer } from "./types";

/**
 * Artikel-Auswahl (W3): die neuesten, aus einer Kategorie oder von Hand gewählt. Gewählte Artikel,
 * die es nicht mehr gibt oder die gerade nicht sichtbar sind, fallen still weg.
 */
export const renderProductGrid: Renderer<"product-grid"> = async (
  section,
  { front, base, member, priority },
) => {
  const s = settingsOf(productGridSection, section);
  const tenantId = front.shop.tenantId;
  let link: { href: string; label: string } | null = {
    href: `${base}/alle`,
    label: "Alle Artikel",
  };
  let products;
  if (s.source === "auswahl") {
    products = await pickedProducts(tenantId, member, s.products);
    // Nur lieferbare: Ausverkaufte fallen weg, die Reihenfolge der Auswahl bleibt
    if (s.onlyInStock) products = products.filter((p) => p.inStock);
    link = null;
  } else if (s.source === "kategorie") {
    const cat = (await shopCategories(tenantId, member)).find((c) => c.id === s.category);
    if (!cat) return null;
    products = await withTenant(db, tenantId, (tx) =>
      listStorefrontProducts(tx, {
        categoryId: cat.id,
        member,
        limit: s.count,
        inStockOnly: s.onlyInStock,
      }),
    );
    link = { href: `${base}/kategorie/${cat.slug}`, label: `Alle aus ${cat.name}` };
  } else {
    products = await newestProducts(tenantId, member, s.count, s.onlyInStock);
  }
  // B2B-Preise (C12)
  products = await withGroupPrices(front, products);
  if (products.length === 0) return null;
  if (s.display === "slider") {
    return (
      <section data-wws="produkt-slider" className="space-y-4">
        <div className={SECTION_HEAD}>
          {s.title ? <SectionTitle>{s.title}</SectionTitle> : <span />}
          {s.showLink && link ? <MoreLink {...link} /> : null}
        </div>
        <ul className="snap-gallery -mx-4 flex gap-3 overflow-x-auto px-4 pb-2">
          {products.map((p, i) => (
            <li key={p.id} className="w-[44%] shrink-0 sm:w-[30%] lg:w-[22%]">
              <ProductCard product={p} base={base} priority={priority && i < 2} />
            </li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <Latest
      title={s.title}
      link={s.showLink ? link : null}
      products={products}
      layout={front.theme.homeLayout}
      base={base}
      eager={priority ? 2 : 0}
    />
  );
};

const ASPECT = {
  hochkant: "aspect-[4/5]",
  quadrat: "aspect-square",
  quer: "aspect-[4/3]",
} as const;
const COLUMNS = ["", "md:grid-cols-1", "md:grid-cols-2", "md:grid-cols-3", "md:grid-cols-4"];

/** Boxen-Kacheln (W4): je Block ein Artikel, groß, mit eigenem Bild, Badge und Farbe */
export const renderBoxTiles: Renderer<"box-tiles"> = async (
  section,
  { front, base, member, priority },
) => {
  const s = settingsOf(boxTilesSection, section);
  const boxes = blocksOf(boxTilesSection, section, "box");
  const ids = boxes.flatMap((b) => (b.settings.product ? [b.settings.product] : []));
  const found = new Map(
    (await withGroupPrices(front, await pickedProducts(front.shop.tenantId, member, ids))).map(
      (p) => [p.id, p],
    ),
  );
  const tiles = boxes.flatMap((box) => {
    const product = box.settings.product ? found.get(box.settings.product) : undefined;
    return product ? [{ box, product }] : [];
  });
  if (tiles.length === 0) return null;
  return (
    <section data-wws="boxen" className="space-y-4">
      {s.title ? <SectionTitle>{s.title}</SectionTitle> : null}
      <ul className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${COLUMNS[s.columns]}`}>
        {tiles.map(({ box, product }, i) => {
          const img = box.settings.image ?? product.cover;
          return (
            <li key={box.id}>
              <Link
                href={`${base}/produkt/${product.slug}`}
                className="shop-card group flex h-full flex-col overflow-hidden rounded-card"
                style={surface(box.settings.background, "surface")}
              >
                <div className={`relative overflow-hidden ${ASPECT[s.aspect]}`}>
                  {img ? (
                    <Picture
                      image={img}
                      alt=""
                      sizes={`(min-width: 768px) ${Math.round(100 / s.columns)}vw, 100vw`}
                      priority={priority && i < 2}
                      className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : null}
                  <Badge text={box.settings.badge} className="absolute left-3 top-3" />
                </div>
                <div className="flex flex-1 items-end justify-between gap-3 p-4">
                  <span className="font-display text-lg font-semibold leading-snug">
                    {box.settings.title || product.title}
                  </span>
                  <Price
                    min={product.minPrice}
                    max={product.maxPrice}
                    className="shrink-0 font-semibold"
                  />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

/** Produkt-Showcase (W4): wenige Artikel groß mit Text, abwechselnd links und rechts */
export const renderShowcase: Renderer<"product-showcase"> = async (
  section,
  { front, base, member, priority },
) => {
  const s = settingsOf(showcaseSection, section);
  const items = blocksOf(showcaseSection, section, "item");
  const ids = items.flatMap((b) => (b.settings.product ? [b.settings.product] : []));
  const found = new Map(
    (await withGroupPrices(front, await pickedProducts(front.shop.tenantId, member, ids))).map(
      (p) => [p.id, p],
    ),
  );
  const rows = items.flatMap((item) => {
    const product = item.settings.product ? found.get(item.settings.product) : undefined;
    return product ? [{ item, product }] : [];
  });
  if (rows.length === 0) return null;
  return (
    <section data-wws="showcase" className="space-y-8">
      {s.title ? <SectionTitle>{s.title}</SectionTitle> : null}
      {rows.map(({ item, product }, i) => {
        const img = item.settings.image ?? product.cover;
        const href = `${base}/produkt/${product.slug}`;
        return (
          <article key={item.id} className="grid items-center gap-6 md:grid-cols-2 md:gap-12">
            {img ? (
              <div
                className={`shop-card aspect-square overflow-hidden rounded-card bg-surface-2 ${i % 2 ? "md:order-2" : ""}`}
              >
                <Picture
                  image={img}
                  alt={product.title}
                  sizes="(min-width: 768px) 576px, 100vw"
                  priority={priority && i === 0}
                  className="size-full object-cover"
                />
              </div>
            ) : null}
            <div className="flex flex-col gap-4">
              <Badge text={item.settings.badge} />
              <h3 className="font-display text-3xl font-semibold leading-tight tracking-tight">
                {product.title}
              </h3>
              <Price
                min={product.minPrice}
                max={product.maxPrice}
                className="text-xl font-semibold"
              />
              {item.settings.text ? (
                <p className="text-lg text-text/90">{item.settings.text}</p>
              ) : null}
              {item.settings.cta ? (
                <Link
                  href={href}
                  className="shop-button inline-flex min-h-12 w-fit items-center rounded-button px-6 font-medium hover:opacity-90"
                >
                  {item.settings.cta}
                  <span className="sr-only">: {product.title}</span>
                </Link>
              ) : null}
            </div>
          </article>
        );
      })}
    </section>
  );
};
