import Link from "next/link";
import { articleCount, formatBestBefore, formatPrice, type OverviewRun } from "@wawisys/db";
import { pickWidth } from "@wawisys/media/srcset";
import { bannerHref, runHref } from "./links";
import { RunBadge } from "./run-badge";

/* Kachel eines Laufs – in der Übersicht des KI Automat und in der Liste der Rabattaktionen */

export const short = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

/** Ein Lauf als Karte: Bild, Artikel, Preis, Termin – führt zum Lauf */
export function RunTile({ item, detail }: { item: OverviewRun; detail: string | null }) {
  const { run, picture } = item;
  const d = run.decision;
  const remnant = run.kind === "remnant";
  const end = d ? (d.endsOn ?? (run.kind !== "mhd" ? d.lastSaleDay : null)) : null;
  const when =
    run.status === "live"
      ? end
        ? `bis ${formatBestBefore(end)}`
        : null
      : run.liveAt && ["prepared", "awaiting_approval", "approved"].includes(run.status)
        ? `live ${short(run.liveAt)}${end ? ` bis ${formatBestBefore(end)}` : ""}`
        : run.periodKey;
  // Banner gibt es für Angebote, die noch laufen oder kommen (Sprint M17: direkt von hier)
  const banner =
    item.campaignId && d && !["ended", "skipped", "stopped", "failed"].includes(run.status);
  return (
    <div
      className="space-y-2 rounded-control border border-border p-3 text-sm has-[a:hover]:border-brand"
      data-lauf={d?.productTitle ?? run.periodKey}
    >
      <Link href={runHref(run)} className="flex gap-3">
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element -- Vorschau aus dem eigenen Speicher
          <img
            src={`/media/${picture.basePath}-${pickWidth(picture, 160)}.webp`}
            alt=""
            loading="lazy"
            className="size-16 shrink-0 rounded-control object-cover"
          />
        ) : (
          <span className="grid size-16 shrink-0 place-items-center rounded-control bg-surface-2 text-xs text-muted">
            {remnant ? "Rest" : run.kind === "sale" ? "Rabatt" : "MHD"}
          </span>
        )}
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{d?.productTitle ?? "Kein Angebot"}</span>
            <RunBadge status={run.status} />
          </span>
          <span className="block text-muted">
            {remnant
              ? "Restposten"
              : run.promotionId
                ? "Rabattaktion"
                : run.kind === "sale"
                  ? "Befristeter Rabatt"
                  : "MHD-Angebot"}
            {run.origin === "manual" ? " · selbst angelegt" : ""}
            {d ? (
              <>
                {" · "}
                <span className="tabular-nums">
                  {run.promotionId
                    ? `−${d.percent} % auf ${articleCount(d.articles ?? 0)}`
                    : `${formatPrice(d.offerPrice)} statt ${formatPrice(d.listPrice)} (−${d.percent} %)`}
                </span>
              </>
            ) : null}
          </span>
          {when ? <span className="block">{when}</span> : null}
          {detail ? <span className="block text-muted">{detail}</span> : null}
        </span>
      </Link>
      {banner ? (
        <Link
          href={bannerHref(run)}
          className="flex min-h-11 items-center gap-2 text-brand underline"
          data-banner-link=""
        >
          {item.ownBanner ? "Fertiges Banner ändern" : "Banner hochladen"}
        </Link>
      ) : null}
    </div>
  );
}
