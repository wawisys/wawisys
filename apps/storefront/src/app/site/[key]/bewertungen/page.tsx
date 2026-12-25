import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  countPageReviews,
  getReviewSettings,
  listPageReviews,
  reviewPageProducts,
  reviewPageSummary,
  withTenant,
  type ReviewPageKind,
} from "@wawisys/db";
import { formatRating, reviewTransparency } from "@wawisys/db/reviews";
import { ReviewCard } from "@/components/reviews/review-card";
import { ReviewForm } from "@/components/reviews/review-form";
import { Transparency } from "@/components/reviews/review-section";
import { Stars } from "@/components/reviews/stars";
import { cx } from "@/lib/cx";
import { db } from "@/lib/db";
import { alternates, getFront, shopBase } from "@/lib/front";

/*
 * Seite „Alle Bewertungen“ (Sprint R4): Artikelbewertungen mit Filter nach Sternen und Artikel,
 * dazu die Shopbewertungen (Service, Versand). Ohne JavaScript bedienbar – Filter sind Links bzw.
 * ein GET-Formular. Kein JSON-LD mit Sternen: Google zeigt Sterne nur für Produkte, Bewertungen
 * eines Shops über sich selbst gelten als „self-serving“.
 */

const PER_PAGE = 20;

type Search = {
  art?: string;
  sterne?: string;
  artikel?: string;
  seite?: string;
  bewertung?: string;
};

const NOTICE = {
  veroeffentlicht: "Danke! Deine Bewertung ist bestätigt und jetzt zu sehen.",
  pruefung:
    "Danke! Deine Bewertung ist bestätigt und erscheint, sobald der Shop sie angesehen hat.",
  "kein-kauf":
    "Wir konnten unter dieser E-Mail-Adresse keine Bestellung finden. Den Shop bewerten können hier nur Kundinnen und Kunden – deine Bewertung wurde nicht veröffentlicht.",
} as const;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Search>;
}): Promise<Metadata> {
  const search = await searchParams;
  const filtered = Object.keys(search).length > 0;
  return {
    title: "Bewertungen",
    description: "Was Kundinnen und Kunden über unsere Artikel und unseren Shop sagen.",
    alternates: await alternates("/bewertungen"),
    // Gefilterte und geblätterte Ansichten nicht einzeln in die Suche
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function ReviewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<Search>;
}) {
  const front = await getFront((await params).key);
  if (!front) notFound();
  const base = await shopBase();
  const search = await searchParams;
  const kind: ReviewPageKind = search.art === "shop" ? "shop" : "product";
  const starsValue = Number(search.sterne);
  const stars =
    Number.isInteger(starsValue) && starsValue >= 1 && starsValue <= 5 ? starsValue : null;
  const productId = kind === "product" ? (z.uuid().safeParse(search.artikel).data ?? null) : null;
  const page = Math.min(500, Math.max(1, Math.floor(Number(search.seite) || 1)));

  const data = await withTenant(db, front.shop.tenantId, async (tx) => {
    const settings = await getReviewSettings(tx);
    if (!settings.enabled) return null;
    const [productSummary, shopSummary] = await Promise.all([
      reviewPageSummary(tx, "product"),
      reviewPageSummary(tx, "shop"),
    ]);
    const filter = { kind, stars, productId };
    const [reviews, total, products] = await Promise.all([
      listPageReviews(tx, { ...filter, limit: PER_PAGE, offset: (page - 1) * PER_PAGE }),
      countPageReviews(tx, filter),
      kind === "product" ? reviewPageProducts(tx) : Promise.resolve([]),
    ]);
    return { settings, productSummary, shopSummary, reviews, total, products };
  });
  if (!data) notFound();

  const summary = kind === "shop" ? data.shopSummary : data.productSummary;
  const pages = Math.max(1, Math.ceil(data.total / PER_PAGE));
  const notice = kind === "shop" ? NOTICE[search.bewertung as keyof typeof NOTICE] : undefined;
  const href = (next: Partial<{ art: ReviewPageKind; sterne: number | null; seite: number }>) => {
    const q = new URLSearchParams();
    const art = next.art ?? kind;
    const s = next.sterne === undefined ? stars : next.sterne;
    if (art === "shop") q.set("art", "shop");
    if (s && next.art === undefined) q.set("sterne", String(s));
    if (art === "product" && productId && next.art === undefined) q.set("artikel", productId);
    if (next.seite && next.seite > 1) q.set("seite", String(next.seite));
    const query = q.toString();
    return `${base}/bewertungen${query ? `?${query}` : ""}`;
  };
  const tabs: { key: ReviewPageKind; label: string; count: number }[] = [
    { key: "product", label: "Artikel", count: data.productSummary.count },
    { key: "shop", label: "Shop", count: data.shopSummary.count },
  ];

  return (
    <div id="bewertungen" className="mx-auto max-w-5xl scroll-mt-20 space-y-6 px-4 py-10">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-semibold">Bewertungen</h1>
        <p className="text-muted">
          Was Kundinnen und Kunden über unsere Artikel und über {front.shop.name} sagen.
        </p>
      </div>
      {notice ? (
        <p role="status" className="rounded-card border border-border bg-surface-2 p-4 text-sm">
          {notice}
        </p>
      ) : null}

      <nav aria-label="Bereiche" className="flex gap-2 overflow-x-auto border-b border-border">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={href({ art: t.key })}
            aria-current={kind === t.key ? "page" : undefined}
            className={cx(
              "-mb-px inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm font-medium",
              kind === t.key ? "border-brand text-text" : "border-transparent text-muted",
            )}
          >
            {t.label}
            <span className="tabular-nums opacity-70">{t.count}</span>
          </Link>
        ))}
      </nav>

      <div className="grid gap-6 md:grid-cols-[minmax(0,18rem)_1fr] md:items-start">
        <div className="space-y-4">
          {summary.count > 0 ? (
            <>
              <div className="flex items-center gap-3">
                <span className="font-display text-5xl font-semibold tabular-nums">
                  {formatRating(summary.average!)}
                </span>
                <div className="space-y-1">
                  <Stars value={summary.average!} size="size-5" />
                  <p className="text-sm text-muted">
                    {summary.count === 1 ? "1 Bewertung" : `${summary.count} Bewertungen`}
                  </p>
                </div>
              </div>
              <ul className="space-y-1" aria-label="Verteilung der Sterne">
                {summary.distribution.map((n, i) => {
                  const value = 5 - i;
                  const active = stars === value;
                  const percent = summary.count ? Math.round((n / summary.count) * 100) : 0;
                  return (
                    <li key={value}>
                      <Link
                        href={href({ sterne: active ? null : value })}
                        aria-current={active ? "true" : undefined}
                        aria-label={`${value} Sterne: ${n} Bewertungen${active ? ", Filter aktiv – entfernen" : ", nur diese zeigen"}`}
                        className={cx(
                          "flex min-h-11 items-center gap-3 rounded-control px-2 text-sm hover:bg-surface-2",
                          active && "bg-surface-2 font-semibold",
                          n === 0 && "pointer-events-none opacity-60",
                        )}
                      >
                        <span className="w-10 shrink-0 tabular-nums">{value} ★</span>
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                          <span
                            className="block h-full rounded-full bg-brand"
                            style={{ width: `${percent}%` }}
                          />
                        </span>
                        <span className="w-8 shrink-0 text-right tabular-nums text-muted">{n}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
          {kind === "product" && data.products.length > 1 ? (
            <form method="get" action={`${base}/bewertungen`} className="space-y-2">
              {stars ? <input type="hidden" name="sterne" value={stars} /> : null}
              <label className="block space-y-1">
                <span className="text-sm font-medium">Artikel</span>
                <select
                  name="artikel"
                  defaultValue={productId ?? ""}
                  className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base"
                >
                  <option value="">Alle Artikel</option>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.count})
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="inline-flex min-h-11 items-center rounded-button border border-border px-5 text-sm font-medium"
              >
                Zeigen
              </button>
            </form>
          ) : null}
          {kind === "shop" ? (
            <ReviewForm
              productId={null}
              productTitle={front.shop.name}
              variantLabels={[]}
              base={base}
              buyersOnly={data.settings.whoCanReview === "buyers"}
              questions={[]}
            />
          ) : null}
        </div>

        <div className="min-w-0 space-y-4">
          {stars || productId ? (
            <p className="text-sm">
              {data.total === 1 ? "1 Bewertung" : `${data.total} Bewertungen`} mit dieser Auswahl.{" "}
              <Link href={href({ art: kind })} className="text-brand underline">
                Alle zeigen
              </Link>
            </p>
          ) : null}
          {data.reviews.length === 0 ? (
            <p className="rounded-card bg-surface-2 p-6 text-center text-muted">
              {summary.count === 0
                ? kind === "shop"
                  ? `Noch keine Bewertungen für ${front.shop.name} – wie war dein Einkauf?`
                  : "Noch keine Bewertungen."
                : "Keine Bewertungen mit dieser Auswahl."}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {data.reviews.map((r) => (
                <ReviewCard
                  key={r.id}
                  review={r}
                  shopName={front.shop.name}
                  base={base}
                  product={r.product}
                />
              ))}
            </ul>
          )}
          {pages > 1 ? (
            <nav aria-label="Seiten" className="flex items-center justify-between gap-3">
              {page > 1 ? (
                <Link
                  href={href({ seite: page - 1 })}
                  rel="prev"
                  className="inline-flex min-h-11 items-center rounded-button border border-border px-5 text-sm font-medium"
                >
                  Zurück
                </Link>
              ) : (
                <span />
              )}
              <span className="text-sm text-muted">
                Seite {Math.min(page, pages)} von {pages}
              </span>
              {page < pages ? (
                <Link
                  href={href({ seite: page + 1 })}
                  rel="next"
                  className="inline-flex min-h-11 items-center rounded-button border border-border px-5 text-sm font-medium"
                >
                  Weiter
                </Link>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </div>
      </div>

      <Transparency
        lines={reviewTransparency(
          data.settings,
          data.reviews.flatMap((r) => (r.importedFrom ? [r.importedFrom] : [])),
          kind,
        )}
      />
    </div>
  );
}
