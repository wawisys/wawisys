import type { Metadata } from "next";
import Link from "next/link";
import {
  aiRunsLeft,
  berlinParts,
  fillTexts,
  formatBestBefore,
  formatPrice,
  formatRunResult,
  getAutomation,
  isoWeek,
  offerMailRecipients,
  runResult,
  SHOP_CHECK_LABELS,
  listRuns,
  mhdWeeklyConfig,
  MODE_LABELS,
  offerReason,
  remnantReason,
  TEXT_FIELDS,
  WEEKDAYS,
  withTenant,
  type AutomationRun,
  type RunResult,
  type TextField,
} from "@wawisys/db";
import { Alert, Badge, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { formatDate } from "@/components/order-badges";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { pauseAction } from "./actions";
import { DecisionForm, OtherBatchForm, TestRunForm } from "./forms";
import { RunBadge } from "./run-badge";
import { AutomatTabs } from "./tabs";

/*
 * KI Automat (Sprint 3) – Übersicht: Zustand, Lauf dieser Woche mit Vorschlag und Freigabe,
 * „Alles anhalten“. Feste Regeln wählen Charge und Preis, die KI schreibt nur die Texte.
 */

export const metadata: Metadata = { title: "KI Automat" };

const dateTime = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

export default async function AutomatPage() {
  const context = await requirePermission("automations:approve");
  const write = allowed(context, "automations:write");
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => ({
    automation: await getAutomation(tx, context.tenant.tenantId),
    runs: await listRuns(tx, 1),
    aiLeft: await aiRunsLeft(tx),
    recipients: await offerMailRecipients(tx),
  }));
  const { automation, aiLeft } = data;
  const config = mhdWeeklyConfig(automation.config);
  const week = isoWeek(berlinParts(new Date()).date);
  const run = data.runs[0] ?? null;
  const thisWeek = run?.periodKey === week ? run : null;
  // Ergebnis: am Ende gespeichert, solange live aktuell gerechnet
  const result =
    run?.result ??
    (run?.status === "live"
      ? await withTenant(db, context.tenant.tenantId, (tx) => runResult(tx, run.id))
      : null);
  return (
    <>
      <PageHeader title="KI Automat" />
      <AutomatTabs context={context} current="uebersicht" />
      <div className="space-y-4">
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">MHD-Wochenangebot</h2>
            {automation.pausedAt ? (
              <Badge tone="danger">Angehalten seit {formatDate(automation.pausedAt)}</Badge>
            ) : automation.enabled ? (
              <Badge tone="brand">An · {MODE_LABELS[automation.mode]}</Badge>
            ) : (
              <Badge tone="neutral">Aus</Badge>
            )}
          </div>
          <p className="text-sm text-muted">
            Jede Woche sucht der Automat die Charge mit dem meisten Warenwert, der sonst vor dem MHD
            liegen bliebe, und schlägt ein Angebot nur für diese Charge vor. Vorbereiten am{" "}
            {WEEKDAYS[config.prepareDay - 1]} um {config.prepareHour} Uhr, live am{" "}
            {WEEKDAYS[config.liveDay - 1]} um {config.liveHour} Uhr, danach prüft wawisys die
            Shopseite.{" "}
            {config.autoMail
              ? `Die Angebotsmail geht am ${WEEKDAYS[config.mailDay - 1]} um ${config.mailHour} Uhr raus, wenn die Prüfung bestanden ist.`
              : "Die Angebotsmail sendest du selbst im Reiter „E-Mail“."}{" "}
            Das Angebot endet spätestens am Tag vor dem nächsten Live-Tag um 23:59 Uhr.
          </p>
          <p className="text-sm">
            Texte:{" "}
            {aiLeft > 0
              ? `von der KI – noch ${aiLeft} ${aiLeft === 1 ? "Lauf" : "Läufe"} in diesem Monat`
              : "fester Standardtext (Tarif ohne KI-Läufe)"}
            . Preis, Menge und Charge bestimmen feste Regeln, nie die KI.
          </p>
          <div className="flex flex-wrap gap-2">
            {automation.pausedAt ? (
              write ? (
                <form action={pauseAction}>
                  <input type="hidden" name="resume" value="1" />
                  <ConfirmButton variant="secondary" question="Automat fortsetzen?">
                    Fortsetzen
                  </ConfirmButton>
                </form>
              ) : null
            ) : (
              <form action={pauseAction}>
                <ConfirmButton
                  variant="danger"
                  question="Alles anhalten? Offene Läufe werden gestoppt und laufende Angebote des Automaten sofort beendet."
                >
                  Alles anhalten
                </ConfirmButton>
              </form>
            )}
            {write && !thisWeek && !automation.pausedAt ? <TestRunForm /> : null}
          </div>
          {!automation.enabled && write ? (
            <p className="text-sm text-muted">
              Der Automat ist aus. Einschalten und den Modus wählen unter{" "}
              <Link href="/automat/einstellungen" className="underline">
                Einstellungen
              </Link>
              ; ein Testlauf geht auch so.
            </p>
          ) : null}
        </Card>

        {run ? (
          <RunCard
            run={run}
            current={run === thisWeek}
            result={result}
            recipients={recipients(data.recipients, config.autoMail)}
          />
        ) : null}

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

const recipients = (n: number, auto: boolean) =>
  `${auto ? "Angebotsmail automatisch" : "Angebotsmail von Hand"} an ${n} ${n === 1 ? "Abonnent" : "Abonnenten"}`;

const MAIL_STATES = {
  started: "Angebotsmail gestartet",
  skipped: "Keine Angebotsmail (Grund im Protokoll)",
  manual: "Angebotsmail von Hand – im Reiter „E-Mail“",
} as const;

function RunCard({
  run,
  current,
  result,
  recipients,
}: {
  run: AutomationRun;
  current: boolean;
  result: RunResult | null;
  recipients: string;
}) {
  const d = run.decision;
  const chosen = run.candidates.find((c) => c.batchId === run.batchId) ?? null;
  const open = run.status === "awaiting_approval" || run.status === "prepared";
  const texts =
    run.texts && d
      ? fillTexts(run.texts, {
          artikel: d.productTitle,
          prozent: String(d.percent),
          preis: formatPrice(d.offerPrice),
          normalpreis: formatPrice(d.listPrice),
          mhd: d.bestBefore ? formatBestBefore(d.bestBefore) : "",
        })
      : null;
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {current ? "Lauf dieser Woche" : "Letzter Lauf"} ({run.periodKey})
        </h2>
        <RunBadge status={run.status} />
      </div>
      {d ? (
        <div className="space-y-1">
          <p className="font-medium">
            {d.productTitle}:{" "}
            <span className="tabular-nums">
              {formatPrice(d.offerPrice)} statt {formatPrice(d.listPrice)}
            </span>
          </p>
          <p className="text-sm text-brand">
            {d.bestBefore
              ? offerReason(d.percent, d.bestBefore)
              : `${remnantReason(d.percent, d.listPrice)} – Preis sinkt dauerhaft für alle Varianten`}
          </p>
          {run.kind === "remnant" ? (
            <p className="text-sm" data-auswahlgrund="">
              Warum dieser Artikel:{" "}
              {d.source === "auto"
                ? `vom Automaten gefunden – ${d.reason ?? "Ladenhüter"}; unter den Ladenhütern der mit dem meisten gebundenen Geld.`
                : "als Restbestand markiert (Haken am Artikel) – unter den markierten der mit dem höchsten Warenwert."}
            </p>
          ) : null}
          {chosen ? (
            <p className="text-sm" data-auswahlgrund="">
              Warum diese Charge: ohne Angebot blieben voraussichtlich {chosen.expectedRest} von{" "}
              {chosen.onHand} Stück liegen (Absatz{" "}
              {chosen.dailySales.toLocaleString("de-DE", { maximumFractionDigits: 1 })} pro Tag),
              Warenwert {formatPrice(chosen.rank)} – der höchste unter den geprüften Chargen.
            </p>
          ) : null}
          <p className="text-sm text-muted">
            {d.quantity} Stück ·{" "}
            {run.kind === "remnant"
              ? `Banner und Mail bis ${formatBestBefore(d.lastSaleDay)}`
              : `letzter Verkaufstag ${formatBestBefore(d.lastSaleDay)}`}
            {run.batchId ? (
              <>
                {" · "}
                <Link href={`/lager/chargen/${run.batchId}`} className="underline">
                  Zur Charge
                </Link>
              </>
            ) : null}
          </p>
        </div>
      ) : run.status === "skipped" ? (
        <p className="text-sm">Keine passende Charge – diese Woche kein Angebot.</p>
      ) : null}
      {run.error ? <Alert tone="danger">{run.error}</Alert> : null}
      {texts ? (
        <dl className="space-y-2 rounded-control border border-border p-3 text-sm">
          {(Object.keys(TEXT_FIELDS) as TextField[]).map((field) => (
            <div key={field}>
              <dt className="text-muted">{TEXT_FIELDS[field].label}</dt>
              <dd>{texts[field]}</dd>
            </div>
          ))}
          <p className="text-xs text-muted">
            {run.textSource === "ai"
              ? `Von der KI geschrieben, geprüft (${Math.round((run.aiMs ?? 0) / 100) / 10} s).`
              : `Fester Standardtext${run.textNote ? ` – ${run.textNote}` : ""}.`}
          </p>
        </dl>
      ) : null}
      {open && d ? (
        <p className="text-sm">
          Vorschau:{" "}
          <Link href="/automat/banner" className="underline">
            Banner und Bilder
          </Link>{" "}
          ·{" "}
          <Link href="/automat/mail" className="underline">
            Angebotsmail
          </Link>{" "}
          · {recipients}
        </p>
      ) : null}
      {run.status === "live" || run.checkStatus ? (
        <div
          className="space-y-1 rounded-control border border-border p-3 text-sm"
          data-pruefung=""
        >
          <p className="font-medium">
            Prüfung der Shopseite:{" "}
            {run.checkStatus === "passed"
              ? "bestanden"
              : run.checkStatus === "failed"
                ? "nicht bestanden – Angebot zurückgenommen"
                : run.checkAttempts > 0
                  ? `läuft (Versuch ${run.checkAttempts} nicht bestanden)`
                  : "läuft"}
          </p>
          {run.checkResult ? (
            <ul>
              {run.checkResult.map((item) => (
                <li key={item.key} className={item.ok ? "text-muted" : "text-danger"}>
                  {item.ok ? "✓" : "✗"} {SHOP_CHECK_LABELS[item.key]}: {item.message}
                </li>
              ))}
            </ul>
          ) : null}
          <p>
            {run.mailStatus
              ? MAIL_STATES[run.mailStatus]
              : run.mailAt && run.checkStatus !== "failed"
                ? `Angebotsmail ab ${dateTime(run.mailAt)}, nach bestandener Prüfung`
                : null}
          </p>
        </div>
      ) : null}
      {result ? (
        <p className="text-sm" data-ergebnis="">
          <span className="font-medium">{run.status === "live" ? "Bisher:" : "Ergebnis:"}</span>{" "}
          {formatRunResult(result)}
        </p>
      ) : null}
      {run.status === "awaiting_approval" ? (
        <DecisionForm
          runId={run.id}
          liveText={
            run.liveAt && run.liveAt > new Date()
              ? `Nach der Freigabe geht das Angebot am ${dateTime(run.liveAt)} live.`
              : "Nach der Freigabe geht das Angebot sofort live."
          }
        />
      ) : null}
      {open && run.kind !== "remnant" ? <OtherBatchForm runId={run.id} /> : null}
      {run.status === "approved" && run.liveAt ? (
        <p className="text-sm">Geht am {dateTime(run.liveAt)} live.</p>
      ) : null}
      {run.candidates.length > 0 ? (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2">
            Geprüfte Chargen ({run.candidates.length})
          </summary>
          <ul className="divide-y divide-border">
            {run.candidates.map((c) => (
              <li key={c.batchId} className="py-2">
                {c.productTitle}
                {c.label ? ` (${c.label})` : ""} · Charge {c.batchNumber} · MHD{" "}
                {formatBestBefore(c.bestBefore)} · {c.onHand} Stück
                <span className="block text-muted">
                  {c.excluded ??
                    `voraussichtlicher Rest ${c.expectedRest} Stück, Warenwert ${formatPrice(c.rank)}`}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="text-sm">
        <Link href={`/automat/protokoll?lauf=${run.id}`} className="underline">
          Protokoll dieses Laufs
        </Link>
      </p>
    </Card>
  );
}
