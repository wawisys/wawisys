import Link from "next/link";
import {
  formatRating,
  QUESTION_NOTE,
  REVIEW_SORTS,
  reviewTransparency,
  type ReviewSort,
} from "@wawisys/db/reviews";
import { pickWidth } from "@wawisys/media/srcset";
import { cx } from "@/lib/cx";
import type { ProductReviews, ReviewTab } from "@/lib/reviews";
import { QuestionForm } from "./question-form";
import { ReviewCard, reviewDate } from "./review-card";
import { ReviewForm } from "./review-form";
import { Stars } from "./stars";

const NOTICE = {
  veroeffentlicht: "Danke! Deine Bewertung ist bestätigt und jetzt zu sehen.",
  pruefung:
    "Danke! Deine Bewertung ist bestätigt und erscheint, sobald der Shop sie angesehen hat.",
  "kein-kauf":
    "Wir konnten unter dieser E-Mail-Adresse keinen Kauf des Artikels finden. Bewerten können hier nur Kundinnen und Kunden des Artikels – deine Bewertung wurde nicht veröffentlicht.",
  frage:
    "Danke! Deine Frage ist bestätigt und beim Shop angekommen. Die Antwort bekommst du per Mail – mit Antwort erscheint sie auch hier.",
} as const;

const TABS: { key: ReviewTab; label: string }[] = [
  { key: "bewertungen", label: "Bewertungen" },
  { key: "shop", label: "Shop" },
  { key: "fragen", label: "Fragen" },
];

/**
 * Bewertungsbereich der Produktseite (Phase R1): Zusammenfassung, Verteilung als Filter,
 * Kundenfotos, Sortierung und Karten. Ohne JavaScript lesbar – Filter sind Links. Seit R4 mit den
 * Reitern „Bewertungen · Shop · Fragen“ (ebenfalls Links, `?reiter=`).
 */
export function ReviewSection({
  data,
  path,
  productId,
  productTitle,
  variantLabels,
  base,
  shopName,
}: {
  data: ProductReviews;
  /** Pfad der Produktseite inklusive Shop-Basis, z. B. /produkt/schal */
  path: string;
  productId: string;
  productTitle: string;
  variantLabels: string[];
  base: string;
  /** Für „Antwort von …“ */
  shopName: string;
}) {
  const { summary, reviews, photos, stars, sort, limit, answer, tab } = data;
  const tabHref = (key: ReviewTab) =>
    `${path}${key === "bewertungen" ? "" : `?reiter=${key}`}#bewertungen`;
  const tabCount: Record<ReviewTab, number> = {
    bewertungen: summary.count,
    shop: data.shop.summary.count,
    fragen: data.questionCount,
  };
  const href = (params: {
    sterne?: number | null;
    sortierung?: ReviewSort;
    anzahl?: number;
    antwort?: { questionId: string; value: string } | null;
  }) => {
    const q = new URLSearchParams();
    const s = params.sterne === undefined ? stars : params.sterne;
    const o = params.sortierung ?? sort;
    const a = params.antwort === undefined ? answer : params.antwort;
    if (s) q.set("sterne", String(s));
    if (o !== "relevant") q.set("sortierung", o);
    if (a) {
      q.set("frage", a.questionId);
      q.set("antwort", a.value);
    }
    if (params.anzahl) q.set("anzahl", String(params.anzahl));
    const query = q.toString();
    return `${path}${query ? `?${query}` : ""}#bewertungen`;
  };
  const answerCount = answer
    ? data.answerFilters
        .find((f) => f.questionId === answer.questionId)
        ?.options.find((o) => o.value === answer.value)?.count
    : undefined;
  const shown = answerCount ?? (stars ? summary.distribution[5 - stars]! : summary.count);
  const form = (
    <ReviewForm
      productId={productId}
      productTitle={productTitle}
      variantLabels={variantLabels}
      base={base}
      buyersOnly={data.settings.whoCanReview === "buyers"}
      questions={data.questions}
    />
  );

  return (
    <section
      id="bewertungen"
      aria-labelledby="bewertungen-titel"
      className="mt-14 scroll-mt-20 space-y-6"
    >
      <h2 id="bewertungen-titel" className="font-display text-2xl font-semibold">
        Bewertungen
      </h2>
      {data.notice ? (
        <p role="status" className="rounded-card border border-border bg-surface-2 p-4 text-sm">
          {NOTICE[data.notice]}
        </p>
      ) : null}

      <nav aria-label="Bereiche" className="flex gap-2 overflow-x-auto border-b border-border">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={tabHref(t.key)}
            scroll={false}
            aria-current={tab === t.key ? "page" : undefined}
            className={cx(
              "-mb-px inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm font-medium",
              tab === t.key ? "border-brand text-text" : "border-transparent text-muted",
            )}
          >
            {t.label}
            <span className="tabular-nums opacity-70">{tabCount[t.key]}</span>
          </Link>
        ))}
      </nav>

      {tab === "shop" ? (
        <ShopTab data={data} base={base} shopName={shopName} />
      ) : tab === "fragen" ? (
        <QuestionsTab
          data={data}
          productId={productId}
          productTitle={productTitle}
          shopName={shopName}
        />
      ) : summary.count === 0 ? (
        <div className="space-y-3 rounded-card bg-surface-2 p-6 text-center">
          <p className="text-muted">Noch keine Bewertungen – schreib die erste.</p>
          {form}
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-[minmax(0,18rem)_1fr] md:items-start">
          <div className="space-y-4">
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
                      href={href({ sterne: active ? null : value, anzahl: undefined })}
                      scroll={false}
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
            {form}
          </div>

          <div className="min-w-0 space-y-5">
            {photos.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-medium">Fotos von Kundinnen und Kunden</h3>
                <ul className="flex gap-2 overflow-x-auto pb-1">
                  {photos.map((p) => (
                    <li key={p.id} className="shrink-0">
                      <a
                        href={`/media/${p.basePath}-${pickWidth(p, 1920)}.webp`}
                        target="_blank"
                        rel="noopener"
                        className="block size-20 overflow-hidden rounded-control bg-surface-2"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- kleines Vorschaubild aus dem Speicher */}
                        <img
                          src={`/media/${p.basePath}-${pickWidth(p, 160)}.webp`}
                          alt="Kundenfoto, große Ansicht"
                          loading="lazy"
                          className="size-full object-cover"
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <nav aria-label="Sortierung" className="flex gap-2 overflow-x-auto pb-1">
              {(Object.entries(REVIEW_SORTS) as [ReviewSort, string][]).map(([key, label]) => (
                <Link
                  key={key}
                  href={href({ sortierung: key, anzahl: undefined })}
                  scroll={false}
                  aria-current={sort === key ? "true" : undefined}
                  className={cx(
                    "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm",
                    sort === key ? "border-brand bg-brand text-brand-contrast" : "border-border",
                  )}
                >
                  {label}
                </Link>
              ))}
            </nav>
            {data.answerFilters.map((f) => (
              <nav
                key={f.questionId}
                aria-label={`Filter: ${f.label}`}
                className="flex items-center gap-2 overflow-x-auto pb-1"
              >
                <span className="shrink-0 text-sm text-muted">{f.label}:</span>
                {f.options.map((o) => {
                  const active = answer?.questionId === f.questionId && answer.value === o.value;
                  return (
                    <Link
                      key={o.value}
                      href={href({
                        antwort: active ? null : { questionId: f.questionId, value: o.value },
                        anzahl: undefined,
                      })}
                      scroll={false}
                      aria-current={active ? "true" : undefined}
                      className={cx(
                        "inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border px-4 text-sm",
                        active ? "border-brand bg-brand text-brand-contrast" : "border-border",
                      )}
                    >
                      {o.value}
                      <span className="tabular-nums opacity-70">{o.count}</span>
                    </Link>
                  );
                })}
              </nav>
            ))}
            {answer ? (
              <p className="text-sm">
                Nur Bewertungen mit „{answer.value}“.{" "}
                <Link
                  href={href({ antwort: null })}
                  scroll={false}
                  className="text-brand underline"
                >
                  Filter entfernen
                </Link>
              </p>
            ) : null}
            {stars ? (
              <p className="text-sm">
                Nur {stars}-Sterne-Bewertungen ({shown}).{" "}
                <Link href={href({ sterne: null })} scroll={false} className="text-brand underline">
                  Alle zeigen
                </Link>
              </p>
            ) : null}

            {reviews.length === 0 ? (
              <p className="text-sm text-muted">Keine Bewertungen mit dieser Auswahl.</p>
            ) : (
              <ul className="divide-y divide-border">
                {reviews.map((r) => (
                  <ReviewCard key={r.id} review={r} shopName={shopName} base={base} />
                ))}
              </ul>
            )}
            {reviews.length === limit && shown > limit ? (
              <Link
                href={href({ anzahl: limit + 10 })}
                scroll={false}
                className="inline-flex min-h-11 items-center rounded-button border border-border px-5 text-sm font-medium"
              >
                Mehr anzeigen
              </Link>
            ) : null}
          </div>
        </div>
      )}

      {tab !== "fragen" ? (
        <Transparency
          lines={reviewTransparency(
            data.settings,
            (tab === "shop" ? data.shop.reviews : reviews).flatMap((r) =>
              r.importedFrom ? [r.importedFrom] : [],
            ),
            tab === "shop" ? "shop" : "product",
          )}
        />
      ) : null}
    </section>
  );
}

/** Pflichthinweis „So prüfen wir Bewertungen“ (§ 5b Abs. 3 UWG) */
export function Transparency({ lines }: { lines: string[] }) {
  return (
    <details className="rounded-card border border-border p-4 text-sm">
      <summary className="min-h-11 cursor-pointer font-medium leading-[2.75rem]">
        So prüfen wir Bewertungen
      </summary>
      <div className="space-y-2 pt-2 text-muted">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </details>
  );
}

/** Reiter „Shop“: Shopbewertungen (Service, Versand) mit Link auf die Seite „Alle Bewertungen“ */
function ShopTab({
  data,
  base,
  shopName,
}: {
  data: ProductReviews;
  base: string;
  shopName: string;
}) {
  const { summary, reviews } = data.shop;
  const form = (
    <ReviewForm
      productId={null}
      productTitle={shopName}
      variantLabels={[]}
      base={base}
      buyersOnly={data.settings.whoCanReview === "buyers"}
      questions={[]}
    />
  );
  return (
    <div className="space-y-5">
      {summary.count === 0 ? (
        <div className="space-y-3 rounded-card bg-surface-2 p-6 text-center">
          <p className="text-muted">
            Noch keine Bewertungen für {shopName} – wie war dein Einkauf?
          </p>
          {form}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <span className="font-display text-4xl font-semibold tabular-nums">
              {formatRating(summary.average!)}
            </span>
            <div className="space-y-1">
              <Stars value={summary.average!} size="size-5" />
              <p className="text-sm text-muted">
                {summary.count === 1
                  ? `1 Bewertung für ${shopName}`
                  : `${summary.count} Bewertungen für ${shopName}`}
              </p>
            </div>
            <div className="w-full sm:ml-auto sm:w-auto">{form}</div>
          </div>
          <ul className="divide-y divide-border">
            {reviews.map((r) => (
              <ReviewCard key={r.id} review={r} shopName={shopName} base={base} />
            ))}
          </ul>
          <Link
            href={`${base}/bewertungen?art=shop`}
            className="inline-flex min-h-11 items-center rounded-button border border-border px-5 text-sm font-medium"
          >
            Alle Shopbewertungen
          </Link>
        </>
      )}
    </div>
  );
}

/** Reiter „Fragen“: beantwortete Fragen und „Frage stellen“ */
function QuestionsTab({
  data,
  productId,
  productTitle,
  shopName,
}: {
  data: ProductReviews;
  productId: string;
  productTitle: string;
  shopName: string;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{QUESTION_NOTE}</p>
        <QuestionForm productId={productId} productTitle={productTitle} />
      </div>
      {data.customerQuestions.length === 0 ? (
        <p className="rounded-card bg-surface-2 p-6 text-center text-muted">
          Noch keine beantworteten Fragen zu diesem Artikel.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {data.customerQuestions.map((q) => (
            <li key={q.id} className="space-y-2 py-5 first:pt-0">
              <p className="font-semibold">
                <span className="sr-only">Frage: </span>
                {q.question}
              </p>
              <p className="text-sm text-muted">
                {q.displayName} · {reviewDate.format(q.askedAt)}
              </p>
              <div className="rounded-control border-l-4 border-brand bg-surface-2 p-3 text-sm">
                <p className="font-medium">
                  Antwort von {shopName}
                  <span className="font-normal text-muted">
                    {" "}
                    · {reviewDate.format(q.answeredAt)}
                  </span>
                </p>
                <p className="mt-1 whitespace-pre-line leading-relaxed">{q.answer}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
