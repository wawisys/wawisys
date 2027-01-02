import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { variantContent } from "@wawisys/db/catalog";
import { offerPrice } from "@wawisys/db/offers";
import {
  boxMonth,
  boxOptions,
  describeMonth,
  activeOffers,
  activeSales,
  REMNANT_NOTE_DAYS,
  remnantNotes,
  restockAlertsEnabled,
  restockConsent,
  getStorefrontProduct,
  nextBestBefore,
  packBox,
  setContents,
  getSubscriptionSettings,
  planTerms,
  plansForProduct,
  productAppBlocks,
  type ShopAppBlock,
  tiersForProducts,
  withTenant,
} from "@wawisys/db";
import { pickWidth } from "@wawisys/media/srcset";
import { breadcrumbs, JsonLd } from "@/components/json-ld";
import { CommerceEvent } from "@wawisys/consent/react";
import { MembersOnly } from "@/components/members-only";
import { planLabel } from "@/lib/cart";
import { db } from "@/lib/db";
import { alternates, deliveryTime, getFront, shopBase, shopOrigin } from "@/lib/front";
import { countProductClick } from "@/lib/popular";
import { memberSession } from "@/lib/portal";
import { groupUnitPrice } from "@wawisys/db/groups";
import { productBrand, productOffers, productPartNumbers, summary } from "@/lib/product-seo";
import { redirectOrNotFound } from "@/lib/redirects";
import { ReviewSection } from "@/components/reviews/review-section";
import { loadProductReviews, type ReviewQuery } from "@/lib/reviews";
import { SectionList } from "@/sections/section-list";
import { ProductView, type ProductBox, type ProductOffer, type ProductSale } from "./product-view";
import { seoMetadata } from "@/lib/seo";
import { AppBlocks } from "@/components/app-blocks";
import { SeoFaq } from "@/components/seo-faq";

type Props = {
  params: Promise<{ key: string; slug: string }>;
  searchParams?: Promise<ReviewQuery & { angebot?: string; variante?: string }>;
};

// Einmal pro Anfrage: generateMetadata und die Seite teilen sich das Ergebnis
const loadBySlug = cache(async (key: string, slug: string) => {
  const front = await getFront(key);
  if (!front) return null;
  const session = await memberSession(front);
  const member = session?.membership ?? null;
  return withTenant(db, front.shop.tenantId, async (tx) => {
    const product = await getStorefrontProduct(tx, decodeURIComponent(slug), front.drafts);
    if (!product) return null;
    // Nur für Mitglieder (S8): ohne Mitgliedschaft nur der Hinweis, kein Preis, kein Bild
    if (product.membersOnly && !member)
      return {
        front,
        product,
        plans: [],
        box: null,
        setItems: null,
        member,
        group: null,
        tiers: [],
        bestBefore: new Map<string, string>(),
        offers: {} as Record<string, ProductOffer>,
        remnant: null,
        sale: null as ProductSale | null,
        restock: false,
        blocks: [] as ShopAppBlock[],
        locked: true,
        signedIn: !!session,
      };
    // Abo-Widget nur, wenn Abos eingeschaltet sind (Einstellungen → Abos)
    const plans = (await getSubscriptionSettings(tx)).enabled
      ? await plansForProduct(tx, product.id)
      : [];
    // Abo-Box (S7): Auswahl bzw. Monatsinhalt; Bestand ergibt sich aus den Inhalten
    let box: ProductBox | null = null;
    if (product.box?.kind === "pick") {
      const options = await boxOptions(tx, product.box.categoryId);
      box = { kind: "pick", count: product.box.count, options };
      const enough = options.reduce((sum, o) => sum + Math.max(0, o.stock), 0) >= product.box.count;
      product.variants = product.variants.map((v) => ({ ...v, stock: enough ? 99 : 0 }));
    } else if (product.box?.kind === "curated" && product.variants[0]) {
      const now = new Date();
      const packed = await packBox(tx, product.variants[0].id, null, now);
      box = { kind: "curated", month: describeMonth(boxMonth(now)), items: packed.items ?? [] };
      product.variants = product.variants.map((v) => ({ ...v, stock: packed.stock ?? 0 }));
    }
    // Set (J): Inhalt je Variante zeigen (J3); der Bestand kommt schon aus den Inhalten.
    // Vorproduziert (Fertigung): gleicher Inhalt, aber eigener Bestand und eigene Chargen
    const setItems: Record<string, { title: string; quantity: number }[]> | null =
      product.isSet || product.assembled ? {} : null;
    if (setItems)
      for (const v of product.variants)
        setItems[v.id] = product.assembled
          ? await setContents(tx, v.id)
          : ((await packBox(tx, v.id, null, new Date())).items ?? []);
    return {
      front,
      product,
      plans,
      box,
      setItems,
      member,
      group: session?.group ?? null,
      // Staffelpreise (C14): die der Gruppe, sonst die für alle
      tiers:
        (await tiersForProducts(tx, [product.id], session?.group?.id ?? null)).get(product.id) ??
        [],
      // MHD im Shop (M3): je Variante das der nächsten Charge
      bestBefore: product.showBestBefore
        ? await nextBestBefore(
            tx,
            product.variants.map((v) => v.id),
          )
        : new Map<string, string>(),
      // Angebot je Charge (KI Automat Sprint 2): nicht bei Abo-Boxen und Sets
      offers: box || product.isSet ? {} : await offersFor(tx, product.variants),
      // Restbestand (KI Automat): Tiefstpreis vor der Senkung, die ersten 30 Tage danach
      remnant: product.remnantReducedAt
        ? Date.now() - product.remnantReducedAt.getTime() < REMNANT_NOTE_DAYS * 86_400_000
          ? Object.fromEntries(
              await remnantNotes(
                tx,
                product.remnantReducedAt,
                product.variants.map((v) => ({ id: v.id, price: v.priceGross })),
              ),
            )
          : {}
        : null,
      // Befristeter Rabatt (Sprint M19): Preise je Variante, beim Start festgehalten
      sale: await saleFor(tx, product.id),
      // Mail „Wieder da“ (C15): nur nachsehen, wenn etwas ausverkauft ist
      restock: product.variants.some((v) => v.stock <= 0) && (await restockAlertsEnabled(tx)),
      blocks: front.appBlocks ? await productAppBlocks(tx, front.shop.tenantId, product.id) : [],
      locked: false,
      signedIn: !!session,
    };
  });
});

async function saleFor(
  tx: Parameters<Parameters<typeof withTenant>[2]>[0],
  productId: string,
): Promise<ProductSale | null> {
  const sale = (await activeSales(tx, [productId])).get(productId);
  return sale
    ? { percent: sale.percent, endsOn: sale.endsOn, prices: Object.fromEntries(sale.prices) }
    : null;
}

async function offersFor(
  tx: Parameters<Parameters<typeof withTenant>[2]>[0],
  variants: { id: string; priceGross: number }[],
): Promise<Record<string, ProductOffer>> {
  const offers = await activeOffers(
    tx,
    variants.map((v) => v.id),
  );
  const result: Record<string, ProductOffer> = {};
  for (const v of variants) {
    const o = offers.get(v.id);
    if (o)
      result[v.id] = {
        id: o.id,
        percent: o.percent,
        price: offerPrice(v.priceGross, o.percent),
        bestBefore: o.bestBefore,
        stock: o.stock,
      };
  }
  return result;
}

async function load(params: Props["params"]) {
  const { key, slug } = await params;
  return loadBySlug(key, slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load(params);
  if (!data) return {};
  const { product } = data;
  const origin = await shopOrigin();
  const image = data.locked ? undefined : product.images[0];
  return {
    // Nur für Mitglieder (S8): nicht in Suchmaschinen
    ...(product.membersOnly ? { robots: { index: false, follow: false } } : {}),
    ...seoMetadata(product, {
      title: product.title,
      description: summary(product.description) || undefined,
    }),
    alternates: await alternates(`/produkt/${product.slug}`),
    openGraph: image
      ? {
          images: [
            {
              url: `${origin}/media/${image.basePath}-${pickWidth(image, 1280)}.webp`,
              width: image.width,
              height: image.height,
            },
          ],
        }
      : undefined,
  };
}

export default async function ProductPage({ params, searchParams }: Props) {
  const data = await load(params);
  if (!data) {
    const { key, slug } = await params;
    return redirectOrNotFound(key, `/produkt/${decodeURIComponent(slug)}`);
  }
  const {
    front,
    product,
    plans,
    box,
    setItems,
    member,
    group,
    tiers,
    bestBefore,
    offers,
    remnant,
    sale,
    restock,
    blocks,
  } = data;
  const base = await shopBase();
  const centered = front.theme.productLayout === "galerie";
  if (data.locked)
    return (
      <MembersOnly
        base={base}
        path={`/produkt/${product.slug}`}
        title={product.title}
        signedIn={data.signedIn}
      />
    );
  await countProductClick(front, product.id);
  const origin = await shopOrigin();
  const delivery = deliveryTime(front);
  // Bewertungen (Phase R1); null = im Shop aus
  const query = (await searchParams) ?? {};
  const reviews = await loadProductReviews(front, product.id, query);
  const variantLabels = [
    ...new Set(
      product.variants
        .map((v) =>
          product.options
            .map((o) => v.optionValues[o.name])
            .filter(Boolean)
            .join(" / "),
        )
        .filter(Boolean),
    ),
  ];
  const tax = front.smallBusiness
    ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet"
    : "inkl. MwSt.";
  // B2B-Preise (C12): Gruppe mit Nettopreisen (nicht bei Kleinunternehmern)
  const net = Boolean(group?.showNet) && !front.smallBusiness;
  const shipping =
    product.delivery === "none"
      ? "ohne Versand"
      : `zzgl. Versandkosten${delivery ? ` · Lieferzeit ${delivery}` : ""}`;
  const netTaxNote = net ? `netto zzgl. MwSt., ${shipping}` : null;
  // Ohne Versand (S8, z. B. Mitgliedschaft): kein Porto, keine Lieferzeit
  const taxNote =
    product.delivery === "none"
      ? `${tax}, ohne Versand`
      : `${tax}, zzgl. Versandkosten${delivery ? ` · Lieferzeit ${delivery}` : ""}`;

  // Schema.org Product mit Angeboten je Variante
  const prices = product.variants.map(
    (v) => offers[v.id]?.price ?? Math.min(v.priceGross, sale?.prices[v.id]?.price ?? v.priceGross),
  );
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: summary(product.description),
    image: product.images
      .slice(0, 5)
      .map((i) => `${origin}/media/${i.basePath}-${pickWidth(i, 1280)}.webp`),
    ...productBrand(product.brand),
    ...productPartNumbers(product.partNumbers),
    sku: product.variants[0]?.sku,
    ...(product.variants[0]?.ean ? { gtin: product.variants[0].ean } : {}),
    offers: productOffers({
      prices,
      inStock: product.variants.some((v) => v.stock > 0 || offers[v.id]),
      url: `${origin}/produkt/${product.slug}`,
      priceValidUntil: sale?.endsOn ?? null,
    }),
    // Sterne in Google (nur Produktbewertungen, nur veröffentlichte)
    ...(reviews && reviews.summary.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: reviews.summary.average,
            reviewCount: reviews.summary.count,
            bestRating: 5,
            worstRating: 1,
          },
          review: reviews.reviews.slice(0, 5).map((r) => ({
            "@type": "Review",
            author: { "@type": "Person", name: r.displayName },
            datePublished: r.publishedAt.toISOString().slice(0, 10),
            reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5 },
            ...(r.title ? { name: r.title } : {}),
            reviewBody: r.body,
          })),
        }
      : {}),
  };

  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 md:pb-0">
        <nav aria-label="Brotkrümel" className="mb-4 text-sm text-muted">
          <Link href={base || "/"} className="hover:text-brand">
            Start
          </Link>
          {product.categoryName ? (
            <>
              {" / "}
              <Link href={`${base}/kategorie/${product.categorySlug}`} className="hover:text-brand">
                {product.categoryName}
              </Link>
            </>
          ) : null}
        </nav>
        {member && !product.subscriptionOnly && !box ? (
          <p className="mb-4 rounded-card bg-surface-2 p-3 text-sm">
            Als Mitglied zahlst du beim Einzelkauf {member.percent} % weniger – der Rabatt steht im
            Warenkorb.
          </p>
        ) : null}
        {product.variants[0] ? (
          // Artikel angesehen (K3) – geht nur mit Einwilligung an die Dienste
          <CommerceEvent
            event={{
              name: "view_item",
              currency: "EUR",
              items: [
                {
                  id: product.variants[0].sku,
                  name: product.title,
                  price: product.variants[0].priceGross,
                  quantity: 1,
                },
              ],
            }}
          />
        ) : null}
        <ProductView
          productId={product.id}
          title={product.title}
          partNumbers={product.partNumbers}
          fitsModels={product.fitsModels}
          options={product.options}
          variants={product.variants.map((v) => ({
            id: v.id,
            sku: v.sku,
            optionValues: v.optionValues,
            priceGross: v.priceGross,
            // Einmalkauf zum Gruppenpreis (C12) oder befristeten Rabatt (M19), wenn niedriger
            oneTimePrice: Math.min(
              group
                ? Math.min(v.priceGross, groupUnitPrice(v.priceGross, v.id, group))
                : v.priceGross,
              sale?.prices[v.id]?.price ?? v.priceGross,
            ),
            taxRate: v.taxRate,
            stock: v.stock,
            bestBefore: bestBefore.get(v.id) ?? null,
            content: variantContent(v.contentAmount, v.contentUnit),
          }))}
          expiryType={product.expiryType}
          offers={offers}
          remnant={remnant}
          sale={sale}
          restock={
            restock
              ? {
                  consent: restockConsent(front.shop.name),
                  privacyHref: `${base}/datenschutz`,
                }
              : null
          }
          // Link aus dem Newsletter (Sprint 3): Angebot vorgewählt
          preferOffer={query.angebot === "1"}
          // Link aus dem Produktfeed (Google Shopping): diese Variante vorgewählt
          preferSku={typeof query.variante === "string" ? query.variante : undefined}
          netTaxNote={netTaxNote}
          groupName={group?.name ?? null}
          tiers={tiers}
          images={product.images}
          videos={product.videos}
          taxNote={taxNote}
          // Nur für Waren – nicht für Mitgliedschaften und Downloads
          warranty={product.delivery !== "none"}
          layout={front.theme.productLayout}
          plans={plans.map(({ plan, variantIds }) => ({
            id: plan.id,
            label: planLabel(plan),
            variantIds,
            terms: planTerms(plan),
          }))}
          // „Nur im Abo“ gilt nur, solange es ein Abo gibt – sonst wäre der Artikel unverkäuflich
          // Boxen gibt es nur im Abo
          subscriptionOnly={(product.subscriptionOnly || Boolean(box)) && plans.length > 0}
          box={box}
          setItems={setItems}
          base={base}
          rating={reviews ? reviews.summary : null}
        />
        <AppBlocks blocks={blocks} position="product_top" base={base} center={centered} />
        {product.description ? (
          <section
            className={`mt-12 max-w-2xl space-y-3 ${front.theme.productLayout === "galerie" ? "mx-auto" : ""}`}
          >
            <h2 className="font-display text-xl font-semibold">Beschreibung</h2>
            <div className="whitespace-pre-line leading-relaxed text-text/90">
              {product.description}
            </div>
          </section>
        ) : null}
        <SeoFaq
          faq={product.seoFaq}
          className="mt-12"
          center={front.theme.productLayout === "galerie"}
        />
        <AppBlocks blocks={blocks} position="product_bottom" base={base} center={centered} />
        {reviews ? (
          <ReviewSection
            data={reviews}
            path={`${base}/produkt/${product.slug}`}
            productId={product.id}
            productTitle={product.title}
            variantLabels={variantLabels}
            base={base}
            shopName={front.shop.name}
          />
        ) : null}
        <JsonLd data={jsonLd} />
        <JsonLd
          data={breadcrumbs([
            { name: front.shop.name, url: `${origin}/` },
            ...(product.categoryName
              ? [{ name: product.categoryName, url: `${origin}/kategorie/${product.categorySlug}` }]
              : []),
            { name: product.title, url: `${origin}/produkt/${product.slug}` },
          ])}
        />
      </div>
      {/* Abschnitte unter jeder Produktseite (Phase W), z. B. Empfehlungen */}
      <SectionList
        sections={front.theme.templates.product}
        front={front}
        base={base}
        member={Boolean(member)}
      />
    </>
  );
}
