import Link from "next/link";
import {
  addDays,
  articleCount,
  berlinParts,
  fillTexts,
  formatBestBefore,
  formatPrice,
  formatRunResult,
  SCHEDULE_AHEAD_DAYS,
  SHOP_CHECK_LABELS,
  offerReason,
  promotionReason,
  remnantReason,
  saleReason,
  TEXT_FIELDS,
  type AutomationRun,
  type RunResult,
  type TextField,
} from "@wawisys/db";
import { Alert, Card } from "@wawisys/ui";
import { DecisionForm, EndSaleForm, OtherBatchForm, ScheduleForm } from "./forms";
import { bannerHref } from "./links";
import { RunBadge } from "./run-badge";

/*
 * Ein Lauf des KI Automat im Detail (Sprint 3, seit Sprint M16 auf eigener Seite): Vorschlag,
 * Texte, Termin von Hand, Freigabe, Prüfung der Shopseite, Ergebnis.
 */

export const dateTime = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

export const recipients = (n: number, auto: boolean) =>
  `${auto ? "Angebotsmail automatisch" : "Angebotsmail von Hand"} an ${n} ${n === 1 ? "Abonnent" : "Abonnenten"}`;

const KIND_TITLES = {
  mhd: "MHD-Angebot",
  remnant: "Restposten",
  sale: "Befristeter Rabatt",
} as const;

const MAIL_STATES = {
  started: "Angebotsmail gestartet",
  skipped: "Keine Angebotsmail (Grund im Protokoll)",
  manual: "Angebotsmail von Hand – unter „KI Automat“ → „E-Mail“",
} as const;

export function RunCard({
  run,
  result,
  recipients,
  weekEnd,
}: {
  run: AutomationRun;
  result: RunResult | null;
  recipients: string;
  /** Ende nach Wochenplan (Vorgabe im Terminfeld) */
  weekEnd: string | null;
}) {
  const d = run.decision;
  const chosen = run.candidates.find((c) => c.batchId === run.batchId) ?? null;
  const open = run.status === "awaiting_approval" || run.status === "prepared";
  const schedulable = open || run.status === "approved";
  const today = berlinParts(new Date()).date;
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
          {run.promotionId ? "Rabattaktion" : KIND_TITLES[run.kind]} · Lauf {run.periodKey}
        </h2>
        <RunBadge status={run.status} />
      </div>
      {d ? (
        <div className="space-y-1">
          <p className="font-medium">
            {d.productTitle}:{" "}
            <span className="tabular-nums">
              {run.promotionId
                ? `−${d.percent} % auf ${articleCount(d.articles ?? 0)}`
                : `${formatPrice(d.offerPrice)} statt ${formatPrice(d.listPrice)}`}
            </span>
          </p>
          <p className="text-sm text-brand">
            {d.bestBefore
              ? offerReason(d.percent, d.bestBefore)
              : run.promotionId
                ? `${promotionReason(d.percent)} – alle Varianten, danach wieder die normalen Preise`
                : run.kind === "sale"
                  ? `${saleReason(d.percent, d.listPrice)} – alle Varianten, danach wieder der normale Preis`
                  : `${remnantReason(d.percent, d.listPrice)} – Preis sinkt dauerhaft für alle Varianten`}
          </p>
          {run.kind === "remnant" ? (
            <p className="text-sm" data-auswahlgrund="">
              Warum dieser Artikel:{" "}
              {d.source === "manual"
                ? "selbst angelegt."
                : d.source === "auto"
                  ? `vom Automaten gefunden – ${d.reason ?? "Ladenhüter"}; unter den Ladenhütern der mit dem meisten gebundenen Geld.`
                  : "als Restbestand markiert (Haken am Artikel) – unter den markierten der mit dem höchsten Warenwert."}
            </p>
          ) : null}
          {run.promotionId ? (
            <p className="text-sm" data-auswahlgrund="">
              Selbst angelegt – im eigenen Shop, auf Marktplätzen nur, wenn unter Einstellungen →
              Marktplätze eingeschaltet. Die Artikel stehen fest; neue kommen nicht dazu.
              {d.skipped ? ` Beim Anlegen nicht dabei: ${d.skipped}.` : ""}
              {schedulable
                ? " Zum Start prüft wawisys Bestand und laufende Angebote noch einmal und rechnet die Rabattpreise aus."
                : ""}
            </p>
          ) : run.kind === "sale" ? (
            <p className="text-sm" data-auswahlgrund="">
              Befristeter Rabatt, selbst angelegt – im eigenen Shop, auf Marktplätzen nur, wenn
              unter Einstellungen → Marktplätze eingeschaltet.
              {run.status === "approved" || run.status === "awaiting_approval"
                ? " Der Rabattpreis steht beim Start fest (Tiefstpreis der letzten 30 Tage dann)."
                : ""}
            </p>
          ) : null}
          {run.origin === "manual" && run.kind === "mhd" ? (
            <p className="text-sm" data-auswahlgrund="">
              Warum diese Charge: selbst angelegt – fester Rabatt bis zum Ende, ohne Rabattstufen.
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
              : run.kind === "sale"
                ? `Rabatt bis ${formatBestBefore(d.endsOn ?? d.lastSaleDay)}, danach ${run.promotionId ? "wieder die normalen Preise" : "wieder der normale Preis"}`
                : d.endsOn
                  ? `Angebot bis ${formatBestBefore(d.endsOn)} (letzter Verkaufstag der Charge ${formatBestBefore(d.lastSaleDay)})`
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
          <Link href={bannerHref(run)} className="underline">
            Banner und Bilder
          </Link>{" "}
          ·{" "}
          <Link href={bannerHref(run)} className="underline">
            Fertiges Banner hochladen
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
      {open && run.kind === "mhd" && run.origin !== "manual" ? (
        <OtherBatchForm runId={run.id} />
      ) : null}
      {run.kind === "sale" && run.status === "live" ? (
        <EndSaleForm runId={run.id} promotion={Boolean(run.promotionId)} />
      ) : null}
      {run.status === "approved" && run.liveAt ? (
        <p className="text-sm">Geht am {dateTime(run.liveAt)} live.</p>
      ) : null}
      {schedulable && d && run.liveAt ? (
        <div className="space-y-2 rounded-control border border-border p-3">
          <h3 className="font-medium">Termin</h3>
          <p className="text-sm text-muted">
            Vorgabe ist der Wochenplan. Hier legst du für dieses Angebot einen eigenen Start und ein
            eigenes Ende fest
            {run.kind === "mhd"
              ? ` – höchstens bis zum letzten Verkaufstag der Charge (${formatBestBefore(d.lastSaleDay)})`
              : ""}
            . Die Angebotsmail geht dann im selben Abstand zum Start raus wie sonst.
          </p>
          <ScheduleForm
            runId={run.id}
            liveDay={berlinParts(run.liveAt).date}
            liveHour={berlinParts(run.liveAt).hour}
            endsOn={d.endsOn ?? (run.kind === "mhd" ? (weekEnd ?? d.lastSaleDay) : d.lastSaleDay)}
            minDay={today}
            maxDay={addDays(today, SCHEDULE_AHEAD_DAYS)}
          />
        </div>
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
