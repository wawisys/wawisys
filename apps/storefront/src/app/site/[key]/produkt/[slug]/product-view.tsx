"use client";

import { useMemo, useRef, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import {
  expiryLabel,
  formatContent,
  formatPrice,
  formatUnitPrice,
  mergeGallery,
  type ExpiryType,
  type OptionValues,
  type ProductOption,
  type VariantContent,
} from "@wawisys/db/catalog";
import { netPrice, tierOffer, type PriceTier } from "@wawisys/db/groups";
import {
  describeDiscount,
  prepaidPrice,
  priceForDelivery,
  subscriptionFacts,
  type PlanTerms,
} from "@wawisys/db/subscriptions";
import { pickWidth, srcSet } from "@wawisys/media/srcset";
import type { ProductLayout } from "@wawisys/db/theme";
import { formatRating } from "@wawisys/db/reviews";
import { formatBestBefore } from "@wawisys/db/batches";
import { offerReason } from "@wawisys/db/offers";
import { remnantReason } from "@wawisys/db/remnant";
import { saleReason, saleUntil } from "@wawisys/db/sale";
import { cx } from "@/lib/cx";
import { galleryRatio } from "@/lib/gallery";
import { ConsentEmbed } from "@/components/consent-embed";
import { videoPosterUrl } from "@wawisys/db/content";
import { Stars } from "@/components/reviews/stars";
import { useCart } from "@/components/cart";
import { dispatchCommerceEvent } from "@wawisys/consent";
import { addOfferToCartAction, addToCartAction } from "../../cart-actions";
import { WishlistButton } from "@/components/wishlist";
import { RestockForm } from "@/components/restock-form";
import { WarrantyNotice } from "@/components/warranty-notice";

interface Variant {
  id: string;
  sku: string;
  optionValues: OptionValues;
  priceGross: number;
  /** Einmalkauf: Preis für die Kundengruppe (C12), sonst wie `priceGross` */
  oneTimePrice?: number;
  taxRate?: number;
  stock: number;
  /** MHD der Charge, die als Nächstes verkauft wird (M3), JJJJ-MM-TT; null = nicht zeigen */
  bestBefore?: string | null;
  /** Inhalt für den Grundpreis (KI Automat Sprint 1); null = keiner */
  content?: VariantContent | null;
}
interface Image {
  id: string;
  basePath: string;
  widths: number[];
  alt: string;
  width: number;
  height: number;
  variantId: string | null;
  position: number;
}

/** Video der Galerie (Sprint Q10) */
interface Video {
  id: string;
  kind: "youtube" | "vimeo" | "file";
  externalId: string | null;
  path: string | null;
  title: string;
  position: number;
}

/** Abo-Plan für das Widget (Sprint S2) */
interface Plan {
  id: string;
  /** „Alle 4 Wochen · 10 %“ */
  label: string;
  /** Varianten, für die der Plan gilt; null = alle */
  variantIds: string[] | null;
  terms: PlanTerms;
}

/** Abo-Box (S7): Auswahl zum Selbstzusammenstellen bzw. Inhalt des Monats */
export type ProductBox =
  | {
      kind: "pick";
      count: number;
      options: { variantId: string; title: string; price: number; stock: number }[];
    }
  | { kind: "curated"; month: string; items: { title: string; quantity: number }[] };

interface Props {
  /** Für die Merkliste (C13); ohne ID kein Herz */
  productId?: string;
  title: string;
  /** Herstellernummern (OE- und Vergleichsnummern) */
  partNumbers?: string[];
  /** Modelle und Typnummern der passenden Geräte */
  fitsModels?: string[];
  options: ProductOption[];
  variants: Variant[];
  images: Image[];
  /** Videos, frei zwischen die Bilder sortiert (Q10) */
  videos?: Video[];
  taxNote: string;
  /** EU-Mitteilung zur gesetzlichen Gewährleistung zeigen (nur bei Waren) */
  warranty?: boolean;
  /** Aus dem Design (Phase G): Bild neben Text oder Galerie über die volle Breite */
  layout?: ProductLayout;
  plans?: Plan[];
  /** Artikel gibt es nur im Abo – Einmalkauf ausgeblendet */
  subscriptionOnly?: boolean;
  /** Pfad-Präfix des Shops (lokal /site/…), für „Jetzt abonnieren“ → Kasse */
  base?: string;
  box?: ProductBox | null;
  /** Set (Phase J): fester Inhalt, einzeln kaufbar */
  /** Set (J): Inhalt je Variante (J3) */
  setItems?: Record<string, { title: string; quantity: number }[]> | null;
  /** Bewertungen (Phase R1); null = im Shop aus */
  rating?: { average: number | null; count: number } | null;
  /** B2B-Preise (C12): Hinweis für Nettopreise; null = brutto */
  netTaxNote?: string | null;
  /** Name der Kundengruppe, wenn ein Gruppenpreis gilt */
  groupName?: string | null;
  /** Staffelpreise (C14) für diesen Kunden, aufsteigend nach Menge */
  tiers?: PriceTier[];
  /** Art des Datums (KI Automat Sprint 1) für die Zeile zum MHD */
  expiryType?: ExpiryType;
  /** Angebot je Charge je Variante (KI Automat Sprint 2) */
  offers?: Record<string, ProductOffer>;
  /** Angebot vorgewählt (Link mit ?angebot=1) */
  preferOffer?: boolean;
  /** Variante vorgewählt (Link aus dem Produktfeed mit ?variante=SKU) */
  preferSku?: string;
  /**
   * Restbestand, vom KI Automat gesenkt: je Variante Tiefstpreis der 30 Tage vor der Senkung und
   * Rabatt (PAngV § 11); leer = nur „Restposten“; null = kein Restbestand
   */
  remnant?: Record<string, { reference: number; percent: number }> | null;
  /** Befristeter Rabatt (Sprint M19); null = keiner */
  sale?: ProductSale | null;
  /** Mail „Wieder da“ (C15) an ausverkauften Varianten; null = aus */
  restock?: { consent: string; privacyHref: string } | null;
}

/** Befristeter Rabatt (Sprint M19): Preis und Tiefstpreis der 30 Tage je Variante */
export interface ProductSale {
  percent: number;
  endsOn: string;
  prices: Record<string, { price: number; reference: number }>;
}

/** Angebot je Charge (KI Automat Sprint 2) für eine Variante */
export interface ProductOffer {
  id: string;
  percent: number;
  /** Angebotspreis brutto */
  price: number;
  bestBefore: string;
  /** Stück im Angebot */
  stock: number;
}

const LOW_STOCK = 3;

/** Breite eines Bilds der Galerie – bei „Galerie oben“ sind am Rechner zwei zu sehen */
const slideWidth = (el: HTMLElement) =>
  (el.firstElementChild as HTMLElement | null)?.offsetWidth || el.clientWidth;

/** Galerie, Varianten-Chips und Kaufleiste – die einzigen interaktiven Teile der Produktseite. */
export function ProductView({
  productId,
  title,
  partNumbers = [],
  fitsModels = [],
  options,
  variants,
  images,
  videos = [],
  taxNote,
  warranty = false,
  layout = "seite",
  plans = [],
  subscriptionOnly = false,
  base = "",
  box = null,
  setItems = null,
  rating = null,
  netTaxNote = null,
  groupName = null,
  tiers = [],
  expiryType = "best_before",
  offers = {},
  preferOffer = false,
  preferSku,
  remnant = null,
  sale = null,
  restock = null,
}: Props) {
  // Abo-Box (S7): gewählte Mengen je Variante
  const [picks, setPicks] = useState<Record<string, number>>({});
  const picked = Object.values(picks).reduce((sum, n) => sum + n, 0);
  const pickIncomplete = box?.kind === "pick" && picked !== box.count;
  const pick = (variantId: string, delta: number) =>
    setPicks((current) => ({
      ...current,
      [variantId]: Math.max(0, (current[variantId] ?? 0) + delta),
    }));
  const wide = layout === "galerie";
  // Start: erste verfügbare Variante, sonst die erste
  const initial =
    (preferSku ? variants.find((v) => v.sku === preferSku) : undefined) ??
    (preferOffer ? variants.find((v) => offers[v.id]) : undefined) ??
    variants.find((v) => v.stock > 0 || offers[v.id]) ??
    variants[0]!;
  const [selected, setSelected] = useState<OptionValues>(initial.optionValues);
  const gallery = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0);
  const slides = useMemo(() => mergeGallery(images, videos), [images, videos]);

  const variant = useMemo(
    () =>
      variants.find((v) => options.every((o) => v.optionValues[o.name] === selected[o.name])) ??
      null,
    [variants, options, selected],
  );

  /** Gibt es eine Variante mit diesem Wert und den übrigen gewählten Werten? */
  function lookup(name: string, value: string) {
    return variants.find(
      (v) =>
        v.optionValues[name] === value &&
        options.every((o) => o.name === name || v.optionValues[o.name] === selected[o.name]),
    );
  }

  function choose(name: string, value: string) {
    const next = { ...selected, [name]: value };
    // Nicht angebotene Kombination: andere Werte an die erste passende Variante angleichen
    const exact = variants.find((v) =>
      options.every((o) => v.optionValues[o.name] === next[o.name]),
    );
    const target = exact ?? variants.find((v) => v.optionValues[name] === value);
    setSelected(target ? target.optionValues : next);
    const index = slides.findIndex(
      (e) => e.type === "image" && e.item.variantId && e.item.variantId === target?.id,
    );
    if (index >= 0) scrollTo(index);
  }

  function scrollTo(index: number) {
    const el = gallery.current;
    if (!el) return;
    el.scrollTo({ left: index * slideWidth(el), behavior: "smooth" });
  }

  // Abo: Pläne der gewählten Variante; „im Abo“ gemerkt, auch wenn die Variante wechselt
  const variantPlans = plans.filter(
    (p) => !variant || p.variantIds === null || p.variantIds.includes(variant.id),
  );
  const [subscribe, setSubscribe] = useState(subscriptionOnly);
  const [planId, setPlanId] = useState(plans[0]?.id ?? null);
  const plan = variantPlans.find((p) => p.id === planId) ?? variantPlans[0] ?? null;
  const inSubscription = Boolean(plan) && (subscribe || subscriptionOnly);
  const noPlanForVariant = subscriptionOnly && !plan;
  const regularPrice = variant
    ? inSubscription
      ? prepaidPrice(variant.priceGross, plan!.terms, 1)
      : (variant.oneTimePrice ?? variant.priceGross)
    : null;
  // Angebot je Charge: nur beim Einmalkauf; ohne normale Ware bleibt nur das Angebot
  const offer = variant && !inSubscription ? offers[variant.id] : undefined;
  const [offerChosen, setOfferChosen] = useState(preferOffer);
  const useOffer = Boolean(offer) && (offerChosen || variant!.stock <= 0);
  const price = useOffer ? offer!.price : regularPrice;
  const stock = useOffer ? offer!.stock : (variant?.stock ?? 0);
  // Befristeter Rabatt (M19): nur, wenn er beim Einmalkauf den Preis macht – durchgestrichen steht
  // dann der niedrigste Preis der letzten 30 Tage (PAngV § 11)
  const saleEntry =
    sale && variant && !inSubscription && !useOffer ? sale.prices[variant.id] : undefined;
  const onSale = !!saleEntry && price === saleEntry.price;
  const strikePrice = onSale ? saleEntry!.reference : (variant?.priceGross ?? null);
  // B2B-Preise (C12): netto nur beim Einmalkauf; Abos zeigen ihre Preise wie bisher brutto
  const showNet = Boolean(netTaxNote) && !inSubscription;
  const shown = (p: number) => (showNet && variant ? netPrice(p, variant.taxRate ?? 19) : p);
  const groupPrice =
    !inSubscription &&
    !useOffer &&
    !onSale &&
    variant &&
    price !== null &&
    price < variant.priceGross
      ? groupName
      : null;
  // Staffelpreise (C14, C16): nur beim Einmalkauf und nur Stufen, die billiger sind als der Preis jetzt
  const tierRows =
    variant && !inSubscription && price !== null
      ? tiers
          .flatMap((t) => {
            const offer = tierOffer(t, variant.priceGross, variant.id);
            return offer ? [{ minQuantity: t.minQuantity, ...offer }] : [];
          })
          .filter((t) => t.price < price)
      : [];

  const soldOut = !variant || stock <= 0;
  const cart = useCart();
  const router = useRouter();
  const [adding, startAdding] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  /** In den Korb; `checkout` = „Jetzt abonnieren“ direkt zur Kasse */
  function add(checkout = false) {
    if (!variant || soldOut || noPlanForVariant) return;
    if (pickIncomplete) return setMessage(`Bitte genau ${box.count} Artikel für deine Box wählen.`);
    setMessage(null);
    startAdding(async () => {
      const result = useOffer
        ? await addOfferToCartAction(offer!.id, 1)
        : await addToCartAction(
            variant.id,
            1,
            inSubscription ? plan!.id : null,
            checkout,
            box?.kind === "pick"
              ? Object.entries(picks)
                  .filter(([, n]) => n > 0)
                  .map(([variantId, quantity]) => ({ variantId, quantity }))
              : null,
          );
      if (!result.ok) return setMessage(result.error);
      // In den Warenkorb (K3) – geht nur mit Einwilligung an die Dienste
      dispatchCommerceEvent({
        name: "add_to_cart",
        currency: "EUR",
        items: [{ id: variant.sku, name: title, price: price ?? variant.priceGross, quantity: 1 }],
      });
      if (result.clamped) setMessage(`Mehr als ${stock} haben wir leider nicht auf Lager.`);
      if (checkout && !result.clamped) return router.push(`${base}/kasse`);
      router.refresh();
      cart.open();
    });
  }

  return (
    <div className={wide ? "space-y-8" : "grid gap-8 md:grid-cols-2 md:gap-12"}>
      <div className="space-y-3">
        <div
          ref={gallery}
          className={cx(
            "snap-gallery flex overflow-x-auto rounded-card bg-surface-2",
            // Galerie: am Rechner zwei Bilder nebeneinander über die volle Breite – erst ab zwei
            // Bildern, sonst mittig in normaler Größe (ein Bild quer zu beschneiden wirkt leer)
            wide && slides.length > 1
              ? "aspect-[var(--gallery)] md:aspect-[calc(var(--gallery)*2)] md:[&>*]:w-1/2"
              : wide
                ? "aspect-[var(--gallery)] md:mx-auto md:max-w-xl"
                : "aspect-[var(--gallery)]",
          )}
          style={
            {
              "--gallery": images.length === 0 && videos.length > 0 ? 16 / 9 : galleryRatio(images),
            } as CSSProperties
          }
          onScroll={(e) =>
            setSlide(Math.round(e.currentTarget.scrollLeft / slideWidth(e.currentTarget)))
          }
          aria-label={`Bilder von ${title}`}
        >
          {slides.length === 0 ? <div className="w-full shrink-0" /> : null}
          {slides.map((entry, i) =>
            entry.type === "image" ? (
              <picture key={entry.item.id} className="w-full shrink-0">
                <source
                  type="image/avif"
                  srcSet={srcSet(entry.item, "avif")}
                  sizes="(min-width: 768px) 50vw, 100vw"
                />
                <img
                  src={`/media/${entry.item.basePath}-${pickWidth(entry.item, 960)}.webp`}
                  srcSet={srcSet(entry.item, "webp")}
                  sizes="(min-width: 768px) 50vw, 100vw"
                  alt={entry.item.alt || title}
                  width={entry.item.width}
                  height={entry.item.height}
                  loading={i === 0 ? "eager" : "lazy"}
                  fetchPriority={i === 0 ? "high" : "auto"}
                  className="size-full object-contain"
                />
              </picture>
            ) : (
              <div key={entry.item.id} data-galerie-video className="w-full shrink-0">
                <GalleryVideo video={entry.item} title={title} />
              </div>
            ),
          )}
        </div>
        {slides.length > 1 ? (
          <div className="flex justify-center gap-2" role="tablist" aria-label="Bild wählen">
            {slides.map((entry, i) => (
              <button
                key={entry.item.id}
                type="button"
                role="tab"
                aria-selected={slide === i}
                aria-label={entry.type === "video" ? `Video (${i + 1})` : `Bild ${i + 1}`}
                onClick={() => scrollTo(i)}
                className="flex size-6 items-center justify-center"
              >
                {entry.type === "video" ? (
                  <svg
                    aria-hidden
                    viewBox="0 0 24 24"
                    className={cx("size-3", slide === i ? "fill-text" : "fill-border")}
                  >
                    <path d="M8 5v14l11-7z" />
                  </svg>
                ) : (
                  <span
                    className={cx(
                      "block size-2 rounded-full",
                      slide === i ? "bg-text" : "bg-border",
                    )}
                  />
                )}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className={cx("space-y-6", wide && "mx-auto max-w-2xl")}>
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <h1
              data-wws="produkt-titel"
              className="font-display text-3xl font-semibold leading-tight tracking-tight"
            >
              {title}
            </h1>
            {productId ? (
              <WishlistButton productId={productId} title={title} className="shrink-0" />
            ) : null}
          </div>
          {partNumbers.length > 0 || fitsModels.length > 0 ? (
            <dl data-wws="produkt-nummern" className="space-y-1 text-sm">
              {partNumbers.length > 0 ? (
                <div>
                  <dt className="inline text-muted">
                    {partNumbers.length === 1 ? "Herstellernummer" : "Herstellernummern"}{" "}
                    (OE-Vergleich):{" "}
                  </dt>
                  <dd className="inline font-semibold tabular-nums">{partNumbers.join(", ")}</dd>
                </div>
              ) : null}
              {fitsModels.length > 0 ? (
                <div>
                  <dt className="inline text-muted">Passt zu: </dt>
                  <dd className="inline">{fitsModels.join(", ")}</dd>
                </div>
              ) : null}
              {variant ? (
                <div>
                  <dt className="inline text-muted">Artikelnummer: </dt>
                  <dd className="inline">{variant.sku}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
          {rating ? (
            <a
              href="#bewertungen"
              className="inline-flex min-h-11 items-center gap-2 text-sm text-muted hover:text-text"
            >
              {rating.count > 0 && rating.average !== null ? (
                <>
                  <Stars value={rating.average} />
                  <span className="tabular-nums">
                    {formatRating(rating.average)} ·{" "}
                    {rating.count === 1 ? "1 Bewertung" : `${rating.count} Bewertungen`}
                  </span>
                </>
              ) : (
                "Noch keine Bewertungen – schreib die erste"
              )}
            </a>
          ) : null}
          <p className="text-2xl font-semibold tabular-nums text-brand">
            {price !== null ? formatPrice(shown(price)) : "–"}
            {variant && price !== null && strikePrice !== null && price !== strikePrice ? (
              <s className="ml-2 text-base font-normal text-muted">
                {formatPrice(shown(strikePrice))}
              </s>
            ) : null}
            {onSale ? (
              <span className="ml-2 inline-block rounded-full bg-brand px-2 py-0.5 align-middle text-sm font-semibold text-brand-contrast">
                −{sale!.percent} %
              </span>
            ) : null}
          </p>
          {groupPrice ? (
            <p className="text-sm font-medium text-brand">Dein Preis für „{groupPrice}“</p>
          ) : null}
          {variant?.content && price !== null ? (
            <p className="text-sm tabular-nums text-muted">
              {formatContent(variant.content)} · {formatUnitPrice(shown(price), variant.content)}
            </p>
          ) : null}
          <p className="text-xs text-muted">{showNet ? netTaxNote : taxNote}</p>
          {warranty ? <WarrantyNotice base={base} /> : null}
          {useOffer ? (
            // Grund der Preissenkung: kurzes MHD (§ 11 Abs. 4 PAngV)
            <p className="text-sm font-medium text-brand">
              {offerReason(offer!.percent, offer!.bestBefore)}
            </p>
          ) : onSale ? (
            // Befristeter Rabatt: Ende und Tiefstpreis der letzten 30 Tage (§ 11 Abs. 1 PAngV)
            <div className="text-sm" data-rabatt="">
              <p className="font-medium text-brand">{saleUntil(sale!.endsOn)}</p>
              <p className="text-muted">{saleReason(sale!.percent, saleEntry!.reference)}</p>
            </div>
          ) : remnant && variant ? (
            // Restbestand: Rabatt vom niedrigsten Preis der letzten 30 Tage (§ 11 Abs. 1 PAngV)
            <p className="text-sm font-medium text-brand" data-restposten="">
              {remnant[variant.id]
                ? remnantReason(remnant[variant.id]!.percent, remnant[variant.id]!.reference)
                : "Restposten – solange der Vorrat reicht"}
            </p>
          ) : variant?.bestBefore && !soldOut ? (
            <p className="text-sm">
              {expiryLabel(expiryType)} {formatBestBefore(variant.bestBefore)}
            </p>
          ) : null}
          {tierRows.length > 0 ? (
            <div className="mt-3 rounded-card border border-border p-3 text-sm">
              <p className="font-medium">Staffelpreise</p>
              <ul className="mt-1 space-y-1">
                {tierRows.map((t) => (
                  <li key={t.minQuantity} className="flex justify-between gap-3">
                    <span>ab {t.minQuantity} Stück</span>
                    <span className="tabular-nums">
                      {formatPrice(shown(t.price))} je Stück{" "}
                      {t.percent ? <span className="text-muted">(−{t.percent} %)</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">
                {variants.length > 1 ? "Alle Varianten zählen zusammen. " : ""}Die Menge stellst du
                im Warenkorb ein.
              </p>
            </div>
          ) : null}
        </div>

        {/* Nur ein Wert: nichts zu wählen, also Text statt Knopf */}
        {options.map((option) =>
          option.values.length === 1 ? (
            <p key={option.name} className="text-sm">
              <span className="font-medium">{option.name}:</span> {option.values[0]}
            </p>
          ) : (
            <fieldset key={option.name} className="space-y-2">
              <legend className="text-sm">
                <span className="font-medium">{option.name}:</span> {selected[option.name]}
              </legend>
              <div className="flex flex-wrap gap-2">
                {option.values.map((value) => {
                  const match = lookup(option.name, value);
                  const offered = variants.some((v) => v.optionValues[option.name] === value);
                  const empty = match ? match.stock <= 0 : false;
                  const active = selected[option.name] === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      disabled={!offered}
                      onClick={() => choose(option.name, value)}
                      className={cx(
                        "min-h-11 min-w-11 rounded-button border px-4 text-sm transition",
                        active ? "border-brand bg-brand" : "border-border hover:border-text",
                        // Genau eine Textfarbe je Zustand (ohne tailwind-merge)
                        active
                          ? empty || !match
                            ? "text-brand-contrast/80"
                            : "text-brand-contrast"
                          : (empty || !match) && "text-muted",
                        (empty || !match) && "line-through decoration-1",
                        !offered && "opacity-40",
                      )}
                    >
                      {value}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ),
        )}

        {offer && variant && variant.stock > 0 ? (
          <fieldset className="space-y-2" data-angebot="">
            <legend className="mb-2 text-sm font-medium">Ware</legend>
            {[false, true].map((choice) => {
              const p = choice ? offer.price : (regularPrice ?? variant.priceGross);
              return (
                <label
                  key={String(choice)}
                  className={cx(
                    "flex min-h-12 cursor-pointer items-center gap-3 rounded-control border px-4 py-3 text-sm",
                    useOffer === choice ? "border-brand" : "border-border",
                  )}
                >
                  <input
                    type="radio"
                    name="ware"
                    checked={useOffer === choice}
                    onChange={() => setOfferChosen(choice)}
                    className="size-5 accent-brand"
                  />
                  <span className="flex-1">
                    <span className="font-medium">
                      {choice ? `Angebot −${offer.percent} %` : "Normale Ware"}
                    </span>
                    <span className="block text-xs text-muted">
                      {choice
                        ? `${expiryLabel("best_before")} ${formatBestBefore(offer.bestBefore)} · noch ${offer.stock} Stück`
                        : variant.bestBefore
                          ? `${expiryLabel(expiryType)} ${formatBestBefore(variant.bestBefore)}`
                          : "Frische Ware"}
                    </span>
                  </span>
                  <span className="text-right tabular-nums">
                    {formatPrice(shown(p))}
                    {variant.content ? (
                      <span className="block text-xs text-muted">
                        {formatUnitPrice(shown(p), variant.content)}
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </fieldset>
        ) : null}

        {variant && variantPlans.length > 0 ? (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Kaufart</legend>
            {subscriptionOnly ? null : (
              <label
                className={cx(
                  "flex min-h-12 cursor-pointer items-center gap-3 rounded-control border px-4 py-3 text-sm",
                  !inSubscription ? "border-brand" : "border-border",
                )}
              >
                <input
                  type="radio"
                  name="kaufart"
                  checked={!inSubscription}
                  onChange={() => setSubscribe(false)}
                  className="size-5 accent-brand"
                />
                <span className="flex-1">Einmalkauf</span>
                <span className="tabular-nums">
                  {/* Gruppenpreis (C12), bei Nettogruppen netto wie oben */}
                  {formatPrice(
                    netTaxNote
                      ? netPrice(variant.oneTimePrice ?? variant.priceGross, variant.taxRate ?? 19)
                      : (variant.oneTimePrice ?? variant.priceGross),
                  )}
                  {netTaxNote ? <span className="text-muted"> netto</span> : null}
                </span>
              </label>
            )}
            <div
              className={cx(
                "space-y-3 rounded-control border px-4 py-3 text-sm",
                inSubscription ? "border-brand" : "border-border",
              )}
            >
              <label className="flex min-h-6 cursor-pointer items-center gap-3">
                <input
                  type="radio"
                  name="kaufart"
                  checked={inSubscription}
                  onChange={() => setSubscribe(true)}
                  className="size-5 accent-brand"
                />
                <span className="flex-1 font-medium">
                  Im Abo
                  {plan?.terms.prepaid ? (
                    <span className="text-brand">
                      {" – "}
                      {plan.terms.prepaid.deliveries} Lieferungen vorab
                    </span>
                  ) : plan?.terms.trial ? (
                    <span className="text-brand">
                      {" – "}
                      {plan.terms.trial.days} Tage{" "}
                      {plan.terms.trial.percent === 100
                        ? "gratis testen"
                        : `${plan.terms.trial.percent} % günstiger testen`}
                    </span>
                  ) : plan && plan.terms.discount.type !== "none" ? (
                    <span className="text-brand">
                      {" – "}
                      {plan.terms.discount.type === "percent"
                        ? `spare ${plan.terms.discount.value} %`
                        : describeDiscount(plan.terms.discount)}
                    </span>
                  ) : null}
                </span>
                <span className="text-right tabular-nums">
                  {plan ? formatPrice(prepaidPrice(variant.priceGross, plan.terms, 1)) : ""}
                  {/* Prepaid (S7): Gesamtpreis vorn, je Lieferung darunter */}
                  {plan?.terms.prepaid ? (
                    <span className="block text-xs text-muted">
                      {plan.terms.prepaid.deliveries} ×{" "}
                      {formatPrice(
                        Math.round(
                          prepaidPrice(variant.priceGross, plan.terms, 1) /
                            plan.terms.prepaid.deliveries,
                        ),
                      )}
                    </span>
                  ) : null}
                  {/* Probezeit (S7): der Preis danach gehört gleich daneben (PAngV) */}
                  {plan?.terms.trial ? (
                    <span className="block text-xs text-muted">
                      danach {formatPrice(priceForDelivery(variant.priceGross, plan.terms, 2))}
                    </span>
                  ) : null}
                </span>
              </label>
              {inSubscription && plan ? (
                <>
                  {variantPlans.length > 1 ? (
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Intervall">
                      {variantPlans.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          role="radio"
                          aria-checked={p.id === plan.id}
                          onClick={() => setPlanId(p.id)}
                          className={cx(
                            "min-h-11 rounded-button border px-3 text-sm",
                            p.id === plan.id
                              ? "border-brand bg-brand text-brand-contrast"
                              : "border-border hover:border-text",
                          )}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted">{plan.label}</p>
                  )}
                  <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted">
                    {subscriptionFacts(
                      plan.terms,
                      [{ listPrice: variant.priceGross, quantity: 1 }],
                      new Date(),
                    ).map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          </fieldset>
        ) : null}

        {box?.kind === "pick" ? (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">
              Deine Box: {picked} von {box.count} gewählt
            </legend>
            <ul className="divide-y divide-border rounded-control border border-border">
              {box.options.map((o) => {
                const n = picks[o.variantId] ?? 0;
                return (
                  <li key={o.variantId} className="flex items-center gap-2 px-3 py-1 text-sm">
                    <span className="min-w-0 flex-1">
                      {o.title}
                      {o.stock <= 0 ? <span className="text-muted"> · ausverkauft</span> : null}
                    </span>
                    <button
                      type="button"
                      aria-label={`${o.title} weniger`}
                      disabled={n === 0}
                      onClick={() => pick(o.variantId, -1)}
                      className="inline-flex size-11 items-center justify-center rounded-button border border-border disabled:opacity-40"
                    >
                      −
                    </button>
                    <span className="w-6 text-center tabular-nums" aria-live="polite">
                      {n}
                    </span>
                    <button
                      type="button"
                      aria-label={`${o.title} mehr`}
                      disabled={picked >= box.count || n >= o.stock}
                      onClick={() => pick(o.variantId, 1)}
                      className="inline-flex size-11 items-center justify-center rounded-button border border-border disabled:opacity-40"
                    >
                      +
                    </button>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ) : box?.kind === "curated" ? (
          <p className="rounded-control border border-border px-4 py-3 text-sm">
            <span className="font-medium">In der Box im {box.month}:</span>{" "}
            {box.items.length > 0
              ? box.items.map((i) => `${i.quantity} × ${i.title}`).join(", ")
              : "steht noch nicht fest"}
          </p>
        ) : variant && setItems && (setItems[variant.id]?.length ?? 0) > 0 ? (
          <div className="rounded-control border border-border px-4 py-3 text-sm">
            <p className="font-medium">Im Set enthalten:</p>
            <ul className="mt-1 list-inside list-disc">
              {setItems[variant.id]!.map((i) => (
                <li key={i.title}>
                  {i.quantity} × {i.title}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {message ? (
          <p className="text-sm font-medium text-danger" role="alert">
            {message}
          </p>
        ) : null}
        <p className="text-sm" aria-live="polite">
          {soldOut ? (
            <span className="text-danger">
              {variants.length > 1 ? "Diese Variante" : "Dieser Artikel"} ist leider ausverkauft.
            </span>
          ) : stock <= LOW_STOCK ? (
            <span className="font-medium text-[oklch(55%_0.15_60)]">
              Nur noch {stock} auf Lager
            </span>
          ) : (
            <span className="text-success">Auf Lager, Lieferzeit 1–3 Werktage</span>
          )}
        </p>

        {restock && variant && soldOut && !box ? (
          // Je Variante ein eigenes Formular – nach dem Wechsel steht es wieder leer da
          <RestockForm key={variant.id} variantId={variant.id} {...restock} />
        ) : null}

        {/* Kaufleiste: am Handy unten fixiert, ab md im Fluss */}
        <div
          data-kaufleiste=""
          className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur md:static md:border-0 md:bg-transparent md:p-0"
        >
          <div className="mx-auto flex max-w-6xl items-center gap-3">
            {inSubscription ? null : (
              <span className="text-lg font-semibold tabular-nums md:hidden">
                {price !== null ? formatPrice(shown(price)) : ""}
              </span>
            )}
            <button
              type="button"
              disabled={soldOut || adding || noPlanForVariant}
              onClick={() => add()}
              data-wws="kaufen-knopf"
              className={cx(
                "min-h-12 flex-1 rounded-button px-4 font-medium disabled:opacity-60",
                inSubscription ? "border border-border bg-surface" : "shop-button px-6",
              )}
            >
              {soldOut
                ? "Ausverkauft"
                : noPlanForVariant
                  ? "Nicht im Abo erhältlich"
                  : adding
                    ? "Wird hinzugefügt …"
                    : "In den Warenkorb"}
            </button>
            {inSubscription && !soldOut ? (
              <button
                type="button"
                disabled={adding}
                onClick={() => add(true)}
                className="shop-button min-h-12 flex-1 rounded-button px-4 font-medium disabled:opacity-60"
              >
                Jetzt abonnieren
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Video in der Galerie (Sprint Q10): eigene Datei direkt aus /media, YouTube/Vimeo als
 * Zwei-Klick-Einbettung mit Vorschaubild vom eigenen Server – bis zum Tipp lädt nichts von außen.
 */
function GalleryVideo({ video, title }: { video: Video; title: string }) {
  const label = video.title || `Video zu ${title}`;
  if (video.kind === "file" && video.path)
    return (
      <video
        src={`/media/${video.path}#t=0.1`}
        controls
        playsInline
        preload="metadata"
        aria-label={label}
        className="size-full bg-text object-contain"
      />
    );
  if ((video.kind === "youtube" || video.kind === "vimeo") && video.externalId)
    return (
      <ConsentEmbed
        kind={video.kind}
        id={video.externalId}
        poster={videoPosterUrl(video.kind, video.externalId)}
        title={label}
        fill
      />
    );
  return null;
}
