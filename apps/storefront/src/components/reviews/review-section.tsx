import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import {
  formatRating,
  formatReviewAnswer,
  REVIEW_SORTS,
  reviewTransparency,
  type ReviewSort,
} from "@wawisys/db/reviews";
import { pickWidth } from "@wawisys/media/srcset";
import { cx } from "@/lib/cx";
import type { ProductReviews } from "@/lib/reviews";
import { ReviewForm } from "./review-form";
import { ReportReview } from "./report-review";
import { ReviewVotes } from "./review-votes";
import { Stars } from "./stars";

const NOTICE = {
  veroeffentlicht: "Danke! Deine Bewertung ist bestätigt und jetzt zu sehen.",
  pruefung:
    "Danke! Deine Bewertung ist bestätigt und erscheint, sobald der Shop sie angesehen hat.",
  "kein-kauf":
    "Wir konnten unter dieser E-Mail-Adresse keinen Kauf des Artikels finden. Bewerten können hier nur Kundinnen und Kunden des Artikels – deine Bewertung wurde nicht veröffentlicht.",
} as const;

const dateFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});
const LONG = 450;

/**
 * Bewertungsbereich der Produktseite (Phase R1): Zusammenfassung, Verteilung als Filter,
 * Kundenfotos, Sortierung und Karten. Ohne JavaScript lesbar – Filter sind Links.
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
  const { summary, reviews, photos, stars, sort, limit, answer } = data;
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

      {summary.count === 0 ? (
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
                  <li key={r.id} className="space-y-2 py-5 first:pt-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Stars value={r.rating} />
                      {r.title ? <h3 className="font-semibold">{r.title}</h3> : null}
                    </div>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                      <span className="font-medium text-text">{r.displayName}</span>
                      {r.verified ? (
                        <span className="inline-flex items-center gap-1 text-success">
                          <BadgeCheck aria-hidden className="size-4" />
                          Verifizierter Kauf
                        </span>
                      ) : null}
                      <span>· {dateFormat.format(r.publishedAt)}</span>
                      {r.variantLabel ? <span>· {r.variantLabel}</span> : null}
                      {r.incentivized ? <span>· Mit Dankeschön bewertet</span> : null}
                      {r.importedFrom ? <span>· Übernommen von {r.importedFrom}</span> : null}
                    </p>
                    {r.body.length > LONG ? (
                      <details className="group">
                        <summary className="cursor-pointer list-none whitespace-pre-line leading-relaxed">
                          <span className="group-open:hidden">
                            {r.body.slice(0, LONG).trimEnd()}…{" "}
                            <span className="text-brand underline">Mehr</span>
                          </span>
                        </summary>
                        <p className="whitespace-pre-line leading-relaxed">{r.body}</p>
                      </details>
                    ) : (
                      <p className="whitespace-pre-line leading-relaxed">{r.body}</p>
                    )}
                    {r.answers.length > 0 ? (
                      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        {r.answers.map((a) => (
                          <div key={a.questionId} className="flex gap-1">
                            <dt className="text-muted">{a.label}:</dt>
                            <dd className="font-medium">{formatReviewAnswer(a.kind, a.value)}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                    {r.media.length > 0 ? (
                      <ul className="flex flex-wrap gap-2">
                        {r.media.map((m) => (
                          <li key={m.id}>
                            <a
                              href={`/media/${m.basePath}-${pickWidth(m, 1920)}.webp`}
                              target="_blank"
                              rel="noopener"
                              className="block size-20 overflow-hidden rounded-control bg-surface-2"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element -- kleines Vorschaubild aus dem Speicher */}
                              <img
                                src={`/media/${m.basePath}-${pickWidth(m, 160)}.webp`}
                                alt={`Foto von ${r.displayName}, große Ansicht`}
                                loading="lazy"
                                className="size-full object-cover"
                              />
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {r.reply ? (
                      <div className="rounded-control border-l-4 border-brand bg-surface-2 p-3 text-sm">
                        <p className="font-medium">
                          Antwort von {shopName}
                          {r.repliedAt ? (
                            <span className="font-normal text-muted">
                              {" "}
                              · {dateFormat.format(r.repliedAt)}
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-1 whitespace-pre-line leading-relaxed">{r.reply}</p>
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-between gap-x-2">
                      <ReviewVotes reviewId={r.id} up={r.helpfulUp} down={r.helpfulDown} />
                      <ReportReview reviewId={r.id} />
                    </div>
                  </li>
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

      <details className="rounded-card border border-border p-4 text-sm">
        <summary className="min-h-11 cursor-pointer font-medium leading-[2.75rem]">
          So prüfen wir Bewertungen
        </summary>
        <div className="space-y-2 pt-2 text-muted">
          {reviewTransparency(
            data.settings,
            reviews.flatMap((r) => (r.importedFrom ? [r.importedFrom] : [])),
          ).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </details>
    </section>
  );
}
