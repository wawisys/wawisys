import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { reviewsSection, settingsOf } from "@wawisys/db/sections";
import { formatRating } from "@wawisys/db/reviews";
import { SectionTitle } from "@/components/home/parts";
import { Picture } from "@/components/picture";
import { Stars } from "@/components/reviews/stars";
import { shopReviews, shownReviews } from "./data";
import type { Renderer } from "./types";

const dateFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});
const SHORT = 280;

export const reviewCount = (n: number) => (n === 1 ? "1 Bewertung" : `${n} Bewertungen`);

/**
 * Abschnitt „Bewertungen“ (R5): die neuesten veröffentlichten Bewertungen mit Text, je mit Link
 * zum Artikel. Fällt weg, wenn Bewertungen aus sind oder es keine passenden gibt. Wählt der
 * Händler nur gute, steht das dabei – Durchschnitt und Anzahl zählen immer alle.
 */
export const renderReviews: Renderer<"reviews"> = async (section, { front, base }) => {
  const s = settingsOf(reviewsSection, section);
  const shop = await shopReviews(front.shop.tenantId);
  if (!shop || shop.summary.count === 0) return null;
  const minStars = Number(s.minStars);
  const reviews = await shownReviews(front.shop.tenantId, minStars, s.count, s.photosOnly);
  if (reviews.length === 0) return null;
  const carousel = s.display === "karussell";
  const choice = [
    minStars === 5 ? "mit 5 Sternen" : minStars > 1 ? `ab ${minStars} Sternen` : "",
    s.photosOnly ? "mit Foto" : "",
  ]
    .filter(Boolean)
    .join(" und ");
  return (
    <section data-wws="bewertungen" className="space-y-6">
      <div className="flex flex-col items-center gap-2 text-center">
        {s.title ? <SectionTitle center>{s.title}</SectionTitle> : null}
        {s.summary && shop.summary.average !== null ? (
          <p className="flex flex-wrap items-center justify-center gap-2 text-sm">
            <Stars value={shop.summary.average} />
            <span>
              <strong>{formatRating(shop.summary.average)}</strong> von 5 ·{" "}
              {reviewCount(shop.summary.count)}
            </span>
          </p>
        ) : null}
      </div>
      <ul
        tabIndex={0}
        aria-label={s.title || "Bewertungen"}
        className={
          carousel
            ? "snap-gallery -mx-4 flex gap-4 overflow-x-auto px-4 pb-2"
            : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        }
      >
        {reviews.map((r) => {
          const body = r.body.length > SHORT ? `${r.body.slice(0, SHORT).trimEnd()}…` : r.body;
          return (
            <li
              key={r.id}
              className={`shop-card flex flex-col gap-3 rounded-card border border-border bg-surface p-5 ${carousel ? "w-[80%] shrink-0 snap-start sm:w-80" : ""}`}
            >
              <Stars value={r.rating} />
              {r.title ? <h3 className="font-semibold">{r.title}</h3> : null}
              <blockquote className="flex-1 whitespace-pre-line leading-relaxed">{body}</blockquote>
              {r.photo ? (
                <Picture
                  image={r.photo}
                  alt={`Kundenfoto zu ${r.product.title}`}
                  sizes="96px"
                  className="size-24 rounded-control object-cover"
                />
              ) : null}
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                <span className="font-medium text-text">{r.displayName}</span>
                {r.verified ? (
                  <span className="inline-flex items-center gap-1 text-success">
                    <BadgeCheck aria-hidden className="size-4" />
                    Verifizierter Kauf
                  </span>
                ) : null}
                <span>· {dateFormat.format(r.publishedAt)}</span>
                {r.incentivized ? <span>· Mit Dankeschön bewertet</span> : null}
                {r.importedFrom ? <span>· Übernommen von {r.importedFrom}</span> : null}
              </p>
              <Link
                href={`${base}/produkt/${r.product.slug}#bewertungen`}
                prefetch={false}
                className="inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline"
              >
                {r.product.title}
              </Link>
            </li>
          );
        })}
      </ul>
      {choice ? (
        <p className="text-center text-sm text-muted">
          Auswahl: die neuesten Bewertungen {choice}.{" "}
          <Link href={`${base}/bewertungen`} className="text-brand underline">
            Alle Bewertungen ansehen
          </Link>
        </p>
      ) : null}
    </section>
  );
};
