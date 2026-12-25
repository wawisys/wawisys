import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { formatReviewAnswer } from "@wawisys/db/reviews";
import type { PublicReview } from "@wawisys/db";
import { pickWidth } from "@wawisys/media/srcset";
import { ReportReview } from "./report-review";
import { ReviewVotes } from "./review-votes";
import { Stars } from "./stars";

export const reviewDate = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});
const dateFormat = reviewDate;
const LONG = 450;

/**
 * Eine Bewertung als Listeneintrag (Produktseite, Reiter „Shop“, Seite „Alle Bewertungen“): Sterne,
 * Name, Hinweise, Text mit „Mehr“, eigene Fragen, Fotos, Antwort des Händlers, „Hilfreich?“ und
 * „Melden“. Mit `product` steht der Artikel als Link darüber.
 */
export function ReviewCard({
  review: r,
  shopName,
  base,
  product,
}: {
  review: PublicReview;
  /** Für „Antwort von …“ */
  shopName: string;
  base: string;
  product?: { title: string; slug: string } | null;
}) {
  return (
    <li className="space-y-2 py-5 first:pt-0">
      {product ? (
        <p className="text-sm">
          <Link
            href={`${base}/produkt/${product.slug}#bewertungen`}
            className="inline-flex min-h-11 items-center font-medium text-brand underline"
          >
            {product.title}
          </Link>
        </p>
      ) : null}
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
              {r.body.slice(0, LONG).trimEnd()}… <span className="text-brand underline">Mehr</span>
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
              <span className="font-normal text-muted"> · {dateFormat.format(r.repliedAt)}</span>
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
  );
}
