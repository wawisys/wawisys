import Link from "next/link";
import { Check } from "lucide-react";
import type { StorefrontCategory, StorefrontProductCard } from "@wawisys/db";
import type { HomeLayout } from "@wawisys/db/theme";
import { ContentBody } from "@/components/content-body";
import { Picture } from "@/components/picture";
import { ProductGrid } from "@/components/product-card";

/*
 * Abschnitte der Startseite (Phase G) außer dem Banner. Das Layout bestimmt, wie sie aussehen;
 * welche in welcher Reihenfolge erscheinen, bestimmt die Vorlage (sections/, Phase W).
 */

export function Usps({ usps }: { usps: string[] }) {
  return (
    <section
      data-wws="vorteile"
      className="border-b border-border"
      style={{ background: "var(--shop-surface)", color: "var(--shop-on-surface)" }}
    >
      <ul
        tabIndex={0}
        aria-label="Vorteile"
        className="snap-gallery mx-auto flex max-w-6xl gap-6 overflow-x-auto px-4 py-3 text-sm sm:justify-center"
      >
        {usps.map((usp) => (
          <li key={usp} className="flex shrink-0 items-center gap-2">
            <Check aria-hidden className="size-4" />
            {usp}
          </li>
        ))}
      </ul>
    </section>
  );
}

const CATEGORY_GRID: Record<HomeLayout, { list: string; tile: string; sizes: string }> = {
  buehne: {
    list: "grid-cols-2 gap-3 md:grid-cols-4",
    tile: "aspect-square",
    sizes: "(min-width: 768px) 25vw, 50vw",
  },
  raster: {
    list: "grid-cols-3 gap-2 md:grid-cols-6",
    tile: "aspect-square",
    sizes: "(min-width: 768px) 16vw, 33vw",
  },
  ruhig: {
    list: "grid-cols-2 gap-6 md:grid-cols-3",
    tile: "aspect-[4/3]",
    sizes: "(min-width: 768px) 33vw, 50vw",
  },
};

export function Categories({
  title,
  categories,
  layout,
  base,
  eager,
}: {
  title: string;
  categories: StorefrontCategory[];
  layout: HomeLayout;
  base: string;
  eager: number;
}) {
  const grid = CATEGORY_GRID[layout];
  // Bühne: Name auf dem Bild; Raster und Ruhig: Name darunter
  const overlay = layout === "buehne";
  return (
    <section data-wws="kategorien" className="space-y-4">
      {title ? (
        <h2
          data-wws="abschnitt-titel"
          className="font-display text-2xl font-semibold tracking-tight"
        >
          {title}
        </h2>
      ) : null}
      <ul className={`grid ${grid.list}`}>
        {categories.map((c, i) => (
          <li key={c.id} className="min-w-0">
            <Link href={`${base}/kategorie/${c.slug}`} className="group block space-y-2">
              <span
                data-wws="kategorie-kachel"
                className={`shop-card relative block overflow-hidden rounded-card bg-surface-2 ${grid.tile}`}
              >
                {c.cover ? (
                  <Picture
                    image={c.cover}
                    alt=""
                    sizes={grid.sizes}
                    priority={i < eager}
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : null}
                {overlay ? (
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/70 to-transparent p-3 font-display text-lg font-semibold wrap-break-word hyphens-auto text-white">
                    {c.name}
                  </span>
                ) : null}
              </span>
              {overlay ? null : (
                <span
                  className={`block font-display font-semibold wrap-break-word hyphens-auto group-hover:text-brand ${layout === "raster" ? "text-sm" : "text-lg"}`}
                >
                  {c.name}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const PRODUCT_GRID: Record<HomeLayout, string> = {
  buehne: "grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4",
  raster: "grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-4 lg:grid-cols-5",
  ruhig: "grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-3",
};

/** Kopf eines Abschnitts: Überschrift links, Link rechts – bricht auf schmalen Schirmen um */
export const SECTION_HEAD = "flex flex-wrap items-baseline justify-between gap-x-4";

/** „Alle ansehen“ neben der Überschrift, mit 44 px hoher Trefferfläche */
export function MoreLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-brand hover:underline"
    >
      {label}
    </Link>
  );
}

export function Latest({
  title,
  link = null,
  products,
  layout,
  base,
  eager,
}: {
  title: string;
  /** „Alle ansehen“ rechts neben der Überschrift; null = keiner */
  link?: { href: string; label: string } | null;
  products: StorefrontProductCard[];
  layout: HomeLayout;
  base: string;
  eager: number;
}) {
  return (
    <section data-wws="neuheiten" className="space-y-4">
      <div className={SECTION_HEAD}>
        <h2
          data-wws="abschnitt-titel"
          className="font-display text-2xl font-semibold tracking-tight"
        >
          {title}
        </h2>
        {link ? <MoreLink {...link} /> : null}
      </div>
      <ProductGrid
        products={products}
        base={base}
        priorityCount={eager}
        className={PRODUCT_GRID[layout]}
      />
    </section>
  );
}

/** Text des Händlers im Format der Inhaltsseiten (kein HTML) */
export function TextBlock({
  block,
  layout,
  base,
}: {
  block: { title: string; text: string };
  layout: HomeLayout;
  base: string;
}) {
  return (
    <section
      data-wws="textblock"
      className={`max-w-2xl space-y-3 ${layout === "ruhig" ? "mx-auto text-center" : ""}`}
    >
      {block.title ? (
        <h2
          data-wws="abschnitt-titel"
          className="font-display text-2xl font-semibold tracking-tight"
        >
          {block.title}
        </h2>
      ) : null}
      {/* Format der Inhaltsseiten (Phase W): Absätze, Listen, fett, Links – kein HTML */}
      <div className="text-lg text-text/90">
        <ContentBody source={block.text} base={base} />
      </div>
    </section>
  );
}
