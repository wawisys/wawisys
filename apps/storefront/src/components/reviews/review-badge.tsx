import Link from "next/link";
import { formatRating, reviewTransparency } from "@wawisys/db/reviews";
import { shopReviews, shownReviews } from "@/sections/data";
import { reviewCount } from "@/sections/reviews";
import { Stars } from "./stars";

/**
 * Schwebendes Bewertungs-Siegel (R5), gewählt unter Shop gestalten: Durchschnitt aller
 * veröffentlichten Bewertungen am Rand jeder Seite. Ein Tipp öffnet die drei neuesten – ohne
 * JavaScript (details). Liegt der Cookie-Knopf auf derselben Seite, rückt das Siegel darüber;
 * auf dem Handy weicht es der Kaufleiste der Produktseite aus (globals.css).
 */
export async function ReviewBadge({
  tenantId,
  side,
  base,
  aboveConsent,
}: {
  tenantId: string;
  side: "links" | "rechts";
  base: string;
  /** Cookie-Knopf liegt in derselben Ecke */
  aboveConsent: boolean;
}) {
  const shop = await shopReviews(tenantId);
  if (!shop || shop.summary.count === 0 || shop.summary.average === null) return null;
  const latest = await shownReviews(tenantId, 1, 3, false);
  const rating = formatRating(shop.summary.average);
  const corner = side === "links" ? "left-4" : "right-4";
  const panel = side === "links" ? "left-0" : "right-0";
  return (
    <details
      data-wws="bewertungs-siegel"
      className={`review-badge group fixed z-40 ${corner} ${aboveConsent ? "bottom-20" : "bottom-4"}`}
    >
      <summary
        aria-label={`Bewertungen: ${rating} von 5 Sternen aus ${reviewCount(shop.summary.count)}`}
        className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm shadow-lg [&::-webkit-details-marker]:hidden"
      >
        <Stars value={shop.summary.average} size="size-4" />
        <strong>{rating}</strong>
        <span className="text-muted">({shop.summary.count})</span>
      </summary>
      <div
        className={`absolute bottom-full ${panel} mb-2 max-h-[calc(100dvh-14rem)] w-80 max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto rounded-card border border-border bg-surface p-4 text-sm shadow-lg`}
      >
        <p>
          <strong>{rating} von 5 Sternen</strong> aus {reviewCount(shop.summary.count)} zu unseren
          Artikeln.
        </p>
        <ul className="divide-y divide-border">
          {latest.map((r) => (
            <li key={r.id} className="space-y-1 py-2">
              <Stars value={r.rating} size="size-3.5" />
              <p className="line-clamp-3">{r.title ? `${r.title} – ${r.body}` : r.body}</p>
              <p className="text-muted">
                {r.displayName}
                {r.verified ? " · Verifizierter Kauf" : ""} ·{" "}
                <Link
                  href={`${base}/produkt/${r.product.slug}#bewertungen`}
                  prefetch={false}
                  className="inline-flex min-h-11 items-center text-brand hover:underline"
                >
                  {r.product.title}
                </Link>
              </p>
            </li>
          ))}
        </ul>
        <Link
          href={`${base}/bewertungen`}
          prefetch={false}
          className="inline-flex min-h-11 items-center font-medium text-brand hover:underline"
        >
          Alle Bewertungen ansehen
        </Link>
        <p className="text-xs text-muted">{reviewTransparency(shop.settings)[0]}</p>
      </div>
    </details>
  );
}
