import Link from "next/link";
import type { StorefrontProductCard } from "@wawisys/db";
import { formatPrice, formatUnitPrice } from "@wawisys/db/catalog";
import { Picture } from "./picture";
import { Price } from "./price";
import { Stars } from "./reviews/stars";
import { WishlistButton } from "./wishlist";

const SIZES = "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw";

export function ProductCard({
  product,
  base,
  priority = false,
}: {
  product: StorefrontProductCard;
  base: string;
  priority?: boolean;
}) {
  return (
    // Herz (Merkliste, C13) neben dem Link statt darin – ein Knopf darf nicht in einem Link liegen
    <div className="relative">
      <WishlistButton
        productId={product.id}
        title={product.title}
        className="absolute right-2 top-2 z-10"
      />
      <Link href={`${base}/produkt/${product.slug}`} className="group block space-y-2">
        <div
          data-wws="produktkachel-bild"
          className="shop-card relative aspect-[var(--shop-tile-aspect,4/5)] overflow-hidden rounded-card bg-surface-2"
        >
          {product.cover ? (
            <>
              <Picture
                image={product.cover}
                alt={product.cover.alt || product.title}
                sizes={SIZES}
                priority={priority}
                className="size-full object-cover"
              />
              {product.hover ? (
                <div className="absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                  <Picture
                    image={product.hover}
                    alt=""
                    sizes={SIZES}
                    className="size-full object-cover"
                  />
                </div>
              ) : null}
            </>
          ) : null}
          {product.inStock ? (
            product.sale ? (
              // Befristeter Rabatt (Sprint M19)
              <span
                data-rabatt-badge=""
                className="absolute left-2 top-2 rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-brand-contrast"
              >
                −{product.sale.percent} %
              </span>
            ) : null
          ) : (
            <span className="absolute left-2 top-2 rounded-full bg-surface/90 px-2 py-0.5 text-xs font-medium text-text">
              ausverkauft
            </span>
          )}
        </div>
        <div className="px-0.5">
          <p data-wws="produktkachel-titel" className="text-sm leading-snug group-hover:underline">
            {product.title}
          </p>
          {product.rating ? (
            <p className="flex items-center gap-1 text-xs text-muted">
              <Stars value={product.rating.average} size="size-3.5" />
              <span className="tabular-nums">({product.rating.count})</span>
            </p>
          ) : null}
          <p className="text-sm font-semibold">
            <Price min={product.minPrice} max={product.maxPrice} />
            {product.net ? <span className="text-xs font-normal text-muted"> netto</span> : null}
            {product.sale && !product.net && product.sale.reference > product.minPrice ? (
              // Durchgestrichen: niedrigster Preis der letzten 30 Tage (PAngV § 11)
              <s
                className="ml-1.5 text-xs font-normal text-muted"
                title="Niedrigster Preis der letzten 30 Tage"
              >
                {formatPrice(product.sale.reference)}
              </s>
            ) : null}
          </p>
          {product.content ? (
            <p className="text-xs tabular-nums text-muted">
              {formatUnitPrice(product.minPrice, product.content)}
            </p>
          ) : null}
          {product.tierFrom ? (
            <p className="text-xs text-muted" data-staffel="">
              Staffelpreise ab {product.tierFrom} Stück
            </p>
          ) : null}
        </div>
      </Link>
    </div>
  );
}

export function ProductGrid({
  products,
  base,
  priorityCount = 0,
  className = "grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4",
}: {
  products: StorefrontProductCard[];
  base: string;
  priorityCount?: number;
  /** Spalten und Abstände – die Startseite wählt sie je Layout (Phase G) */
  className?: string;
}) {
  return (
    <ul className={`grid ${className}`}>
      {products.map((p, i) => (
        <li key={p.id}>
          <ProductCard product={p} base={base} priority={i < priorityCount} />
        </li>
      ))}
    </ul>
  );
}
