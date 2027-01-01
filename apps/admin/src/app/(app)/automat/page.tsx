import type { Metadata } from "next";
import Link from "next/link";
import {
  articleCount,
  addDays,
  aiRunsLeft,
  automatOverview,
  berlinAt,
  berlinParts,
  formatBestBefore,
  formatPrice,
  formatRunResult,
  getAutomation,
  isoWeek,
  mhdWeeklyConfig,
  MODE_LABELS,
  remnantCandidates,
  runResult,
  WEEKDAYS,
  withTenant,
  type OverviewRun,
  type RunResult,
} from "@wawisys/db";
import { pickWidth } from "@wawisys/media/srcset";
import { Badge, Card, buttonClass } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { formatDate } from "@/components/order-badges";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { pauseAction } from "./actions";
import { TestRunForm } from "./forms";
import { RunBadge } from "./run-badge";
import { AutomatTabs } from "./tabs";

/*
 * KI Automat – Übersicht (seit Sprint M16 in drei Spalten): was jetzt live ist, was geplant ist
 * und was zuletzt lief, jeweils mit Artikelbild. Ein Klick öffnet den Lauf mit Vorschlag, Termin
 * und Freigabe. Feste Regeln wählen Charge, Artikel und Preis, die KI schreibt nur die Texte.
 */

export const metadata: Metadata = { title: "KI Automat" };

const short = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

export default async function AutomatPage() {
  const context = await requirePermission("automations:approve");
  const write = allowed(context, "automations:write");
  const tenantId = context.tenant.tenantId;
  const now = new Date();
  const data = await withTenant(db, tenantId, async (tx) => {
    const automation = await getAutomation(tx, tenantId);
    const config = mhdWeeklyConfig(automation.config);
    const overview = await automatOverview(tx);
    const results = new Map<string, RunResult>();
    for (const item of overview.live) results.set(item.run.id, await runResult(tx, item.run.id));
    const next = await remnantCandidates(tx, now, {
      auto: config.remnantAuto
        ? { days: config.remnantDays, months: config.remnantMonths, percent: config.remnantPercent }
        : null,
    });
    return {
      automation,
      config,
      overview,
      results,
      aiLeft: await aiRunsLeft(tx),
      next: next.slice(0, 3),
    };
  });
  const { automation, config, overview, results, aiLeft } = data;
  const today = berlinParts(now).date;
  const week = isoWeek(today);
  const all = [...overview.live, ...overview.planned, ...overview.recent];
  const thisWeek = all.some((r) => r.run.periodKey === week);
  // Nächster Wochenlauf: diese Woche, solange er noch nicht lief, sonst die nächste
  const prepareThisWeek = berlinAt(today, config.prepareDay, config.prepareHour);
  const nextWeekDay = !thisWeek && prepareThisWeek > now ? today : addDays(today, 7);
  const nextPrepare = berlinAt(nextWeekDay, config.prepareDay, config.prepareHour);
  const nextLive = berlinAt(nextWeekDay, config.liveDay, config.liveHour);
  const waiting = overview.planned.filter((r) => r.run.status === "awaiting_approval").length;
  const firstWaiting = overview.planned.find((r) => r.run.status === "awaiting_approval");
  const busy = overview.live.length + overview.planned.length > 0;
  // Status-Leiste (Sprint M18): eine Zeile mit dem Zustand, darunter genau ein passender Knopf
  const skippedNow = overview.recent.find(
    (r) => r.run.periodKey === week && r.run.status === "skipped" && !r.run.decision,
  );
  const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);
  const state = automation.pausedAt
    ? "Angehalten – es geht kein Angebot live und keine Mail raus."
    : waiting > 0
      ? count(
          waiting,
          "Ein Angebot wartet auf deine Freigabe.",
          "Angebote warten auf deine Freigabe.",
        )
      : overview.live.length > 0
        ? `${count(overview.live.length, "Ein Angebot ist live", "Angebote sind live")}${
            overview.planned.length > 0 ? `, ${overview.planned.length} geplant` : ""
          }.`
        : overview.planned.length > 0
          ? `${count(overview.planned.length, "Ein Angebot ist geplant", "Angebote sind geplant")} – live ${short(
              overview.planned[0]!.run.liveAt ?? nextLive,
            )}.`
          : automation.enabled
            ? `Gerade kein Angebot · nächster Vorschlag ${short(nextPrepare)}.`
            : `Diese Woche kein Angebot${skippedNow ? " – keine passende Charge gefunden" : ""}.`;

  return (
    <>
      <PageHeader title="KI Automat" />
      <AutomatTabs context={context} current="uebersicht" />
      <div className="space-y-4">
        <Card className="space-y-3" data-status-leiste="">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold" data-zustand="">
              {state}
            </h2>
            {automation.pausedAt ? (
              <Badge tone="danger">Angehalten seit {formatDate(automation.pausedAt)}</Badge>
            ) : automation.enabled ? (
              <Badge tone="brand">An · {MODE_LABELS[automation.mode]}</Badge>
            ) : (
              <Badge tone="neutral">Automat aus</Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {automation.pausedAt ? (
              write ? (
                <form action={pauseAction}>
                  <input type="hidden" name="resume" value="1" />
                  <ConfirmButton variant="primary" question="Automat fortsetzen?">
                    Fortsetzen
                  </ConfirmButton>
                </form>
              ) : null
            ) : firstWaiting ? (
              <Link
                href={`/automat/lauf/${firstWaiting.run.id}`}
                className={buttonClass("primary")}
              >
                Ansehen und freigeben
              </Link>
            ) : write ? (
              <Link href="/automat/neu" className={buttonClass("primary")} data-selbst-anlegen="">
                Angebot selbst anlegen
              </Link>
            ) : null}
            {write && !automation.pausedAt && firstWaiting ? (
              <Link href="/automat/neu" className={buttonClass("primary")} data-selbst-anlegen="">
                Angebot selbst anlegen
              </Link>
            ) : null}
            {busy && !automation.pausedAt ? (
              <form action={pauseAction}>
                <ConfirmButton
                  variant="danger"
                  question="Alles anhalten? Offene Läufe werden gestoppt und laufende Angebote des Automaten sofort beendet."
                >
                  Alles anhalten
                </ConfirmButton>
              </form>
            ) : null}
            {!automation.enabled && write ? (
              <Link
                href="/automat/einstellungen"
                className="inline-flex min-h-11 items-center px-2 text-sm underline"
              >
                Automat einschalten
              </Link>
            ) : null}
          </div>
          <details className="text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center text-muted">
              So arbeitet der Automat
            </summary>
            <div className="space-y-3 pt-1">
              <p className="text-muted">
                Jede Woche ein MHD-Angebot für die Charge mit dem meisten Warenwert, der sonst
                liegen bliebe, und ein Restposten. Wochenplan: vorbereiten{" "}
                {WEEKDAYS[config.prepareDay - 1]} {config.prepareHour} Uhr · live{" "}
                {WEEKDAYS[config.liveDay - 1]} {config.liveHour} Uhr ·{" "}
                {config.autoMail
                  ? `Mail ${WEEKDAYS[config.mailDay - 1]} ${config.mailHour} Uhr nach bestandener Prüfung`
                  : "Mail von Hand im Reiter „E-Mail“"}
                . Start und Ende lassen sich je Angebot ändern. Texte:{" "}
                {aiLeft > 0
                  ? `von der KI – noch ${aiLeft} ${aiLeft === 1 ? "Lauf" : "Läufe"} in diesem Monat`
                  : "fester Standardtext"}
                ; Preis, Menge und Artikel bestimmen feste Regeln, nie die KI. Ein selbst angelegtes
                Angebot läuft genauso, auch wenn der Automat aus ist.
              </p>
              {write && !automation.pausedAt ? (
                thisWeek ? (
                  <p className="text-muted">
                    Testlauf: diese Woche gab es schon einen Lauf – der nächste Testlauf geht ab
                    Montag.
                  </p>
                ) : (
                  <div className="space-y-1">
                    <p className="text-muted">
                      Testlauf: der Automat sucht jetzt eine Charge und einen Restposten und legt
                      die Vorschläge zur Freigabe an.
                    </p>
                    <TestRunForm />
                  </div>
                )
              ) : null}
            </div>
          </details>
        </Card>

        <div className="grid gap-4 lg:grid-cols-3">
          <Column title="Jetzt live" count={overview.live.length} data="live">
            {overview.live.length === 0 ? (
              <Empty>Gerade läuft kein Angebot des Automaten.</Empty>
            ) : (
              overview.live.map((item) => (
                <RunTile
                  key={item.run.id}
                  item={item}
                  detail={(() => {
                    const r = results.get(item.run.id);
                    return r ? `Bisher: ${formatRunResult(r)}` : null;
                  })()}
                />
              ))
            )}
          </Column>

          <Column title="Geplant" count={overview.planned.length} data="geplant">
            {overview.planned.map((item) => (
              <RunTile key={item.run.id} item={item} detail={null} />
            ))}
            <div className="space-y-1 rounded-control border border-dashed border-border p-3 text-sm">
              <p className="font-medium">Nächster Wochenlauf</p>
              <p className="text-muted">
                {automation.enabled && !automation.pausedAt
                  ? `Vorschlag ${short(nextPrepare)}, live ${short(nextLive)}`
                  : "Automat ist aus – kein Wochenlauf geplant."}
              </p>
              {data.next.length > 0 ? (
                <p>
                  Restposten als Nächstes:{" "}
                  {data.next.map((c, i) => (
                    <span key={c.productId}>
                      {i > 0 ? " · " : ""}
                      {c.productTitle}
                    </span>
                  ))}{" "}
                  ·{" "}
                  <Link href="/automat/restposten" className="underline">
                    alle
                  </Link>
                </p>
              ) : null}
            </div>
          </Column>

          <Column title="Zuletzt" count={null} data="zuletzt">
            {overview.recent.length === 0 ? (
              <Empty>Noch kein Lauf beendet.</Empty>
            ) : (
              overview.recent.map((item) => (
                <RunTile
                  key={item.run.id}
                  item={item}
                  detail={
                    item.run.result
                      ? formatRunResult(item.run.result)
                      : item.run.status === "skipped" && !item.run.decision
                        ? "Keine passende Charge – kein Angebot."
                        : (item.run.error ?? null)
                  }
                />
              ))
            )}
            <Link
              href="/automat/protokoll"
              className="inline-flex min-h-11 items-center text-sm underline"
            >
              Protokoll aller Läufe
            </Link>
          </Column>
        </div>

        <Card className="space-y-2 text-sm">
          <h2 className="font-semibold">Dazu im Lager und Einkauf</h2>
          <p>
            <Link href="/lager/mhd" className="underline">
              MHD-Übersicht
            </Link>{" "}
            – alle Chargen nach Restlaufzeit, abgelaufene ausbuchen.{" "}
            <Link href="/einkauf/vorschlag" className="underline">
              Bestellvorschlag
            </Link>{" "}
            – Nachbestellung aus Abverkauf.
          </p>
        </Card>
      </div>
    </>
  );
}

function Column({
  title,
  count,
  data,
  children,
}: {
  title: string;
  count: number | null;
  data: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="space-y-3" data-spalte={data}>
      <h2 className="font-semibold">
        {title}
        {count !== null ? <span className="ml-1 text-muted">({count})</span> : null}
      </h2>
      {children}
    </Card>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}

/** Ein Lauf als Karte: Bild, Artikel, Preis, Termin – führt zum Lauf */
function RunTile({ item, detail }: { item: OverviewRun; detail: string | null }) {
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
      <Link href={`/automat/lauf/${run.id}`} className="flex gap-3">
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
          href={`/automat/banner#banner-${run.id}`}
          className="flex min-h-11 items-center gap-2 text-brand underline"
          data-banner-link=""
        >
          {item.ownBanner ? "Fertiges Banner ändern" : "Banner hochladen"}
        </Link>
      ) : null}
    </div>
  );
}
