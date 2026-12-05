import type { Metadata } from "next";
import { COHORT_STEPS, subscriptionMetrics, withTenant } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Card, cn } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Abo-Auswertung" };

const PERCENT = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 1 });
const MONTH = new Intl.DateTimeFormat("de-DE", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

/** „2026-11“ → „Nov. 26“ */
const monthLabel = (key: string) => MONTH.format(new Date(`${key}-15T12:00:00Z`));
const percent = (v: number | null) => (v === null ? "–" : PERCENT.format(v));

/** Kennzahlen der Kundenabos (Sprint S9, Schritt 1) */
export default async function SubscriptionMetricsPage() {
  const { tenant } = await requirePermission("subscriptions:read");
  const m = await withTenant(db, tenant.tenantId, (tx) => subscriptionMetrics(tx));
  const last = m.months.at(-2);
  const tiles = [
    {
      label: "Laufende Abos",
      value: String(m.running),
      hint: m.paused > 0 ? `davon ${m.paused} pausiert` : "aktiv oder bis zum Ende beliefert",
    },
    { label: "MRR", value: formatPrice(m.mrr), hint: "wiederkehrender Umsatz je Monat" },
    { label: "Nächste 30 Tage", value: formatPrice(m.forecast30), hint: "erwartete Abo-Umsätze" },
    { label: "Nächste 90 Tage", value: formatPrice(m.forecast90), hint: "erwartete Abo-Umsätze" },
    {
      label: "Abwanderung Vormonat",
      value: percent(last?.churnRate ?? null),
      hint: last ? `${monthLabel(last.month)}: ${last.stopped} Abgänge` : "",
    },
  ];
  // Monate vor dem ersten Abo weglassen – neueste zuerst
  const first = m.months.findIndex((r) => r.started > 0 || r.runningAtStart > 0 || r.stopped > 0);
  const months = (first < 0 ? m.months.slice(-1) : m.months.slice(first)).reverse();

  return (
    <>
      <PageHeader title="Abo-Auswertung" />
      <div className="space-y-6">
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {tiles.map((t) => (
            <li key={t.label}>
              <Card className="h-full space-y-1">
                <p className="text-sm text-muted">{t.label}</p>
                <p className="text-2xl font-semibold tabular-nums">{t.value}</p>
                <p className="text-xs text-muted">{t.hint}</p>
              </Card>
            </li>
          ))}
        </ul>

        <Card className="space-y-3">
          <h2 className="font-medium">Monate</h2>
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[28rem] text-sm tabular-nums">
              <thead className="text-left text-muted">
                <tr>
                  <th className="py-2 pr-4 font-medium">Monat</th>
                  <th className="py-2 pr-4 text-right font-medium">Neu</th>
                  <th className="py-2 pr-4 text-right font-medium">Abgänge</th>
                  <th className="py-2 pr-4 text-right font-medium">Laufend am 1.</th>
                  <th className="py-2 text-right font-medium">Abwanderung</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {months.map((r, i) => (
                  <tr key={r.month}>
                    <td className="py-2 pr-4">
                      {monthLabel(r.month)}
                      {i === 0 ? <span className="text-muted"> (läuft)</span> : null}
                    </td>
                    <td className="py-2 pr-4 text-right">{r.started}</td>
                    <td className="py-2 pr-4 text-right">{r.stopped}</td>
                    <td className="py-2 pr-4 text-right">{r.runningAtStart}</td>
                    <td className="py-2 text-right">{percent(r.churnRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="space-y-3">
          <div>
            <h2 className="font-medium">Bindung nach Startmonat</h2>
            <p className="text-sm text-muted">
              Wie viele der in einem Monat abgeschlossenen Abos nach 1, 2, 3, 6 und 12 Monaten noch
              laufen.
            </p>
          </div>
          {m.cohorts.length === 0 ? (
            <p className="text-sm text-muted">Noch keine Abos in den letzten zwölf Monaten.</p>
          ) : (
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table className="w-full min-w-[30rem] text-sm tabular-nums">
                <thead className="text-left text-muted">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Start</th>
                    <th className="py-2 pr-4 text-right font-medium">Abos</th>
                    {COHORT_STEPS.map((k) => (
                      <th key={k} className="py-2 pr-4 text-right font-medium last:pr-0">
                        {k} {k === 1 ? "Monat" : "Mon."}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {m.cohorts.map((c) => (
                    <tr key={c.month}>
                      <td className="py-2 pr-4">{monthLabel(c.month)}</td>
                      <td className="py-2 pr-4 text-right">{c.size}</td>
                      {c.retention.map((r, i) => (
                        <td
                          key={COHORT_STEPS[i]}
                          className={cn(
                            "py-2 pr-4 text-right last:pr-0",
                            r !== null && r < 0.5 && "text-danger",
                          )}
                        >
                          {percent(r)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <h2 className="font-medium">Kündigungsgründe (12 Monate)</h2>
          {m.reasons.length === 0 ? (
            <p className="text-sm text-muted">Keine Kündigungen in den letzten zwölf Monaten.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {m.reasons.map((r) => (
                <li key={r.reason} className="flex justify-between gap-4 py-2">
                  <span>{r.reason}</span>
                  <span className="tabular-nums">{r.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <details className="text-sm text-muted">
          <summary className="min-h-11 cursor-pointer py-2 font-medium text-text">
            So wird gerechnet
          </summary>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Laufend: aktive Abos, pausierte (auch auf Widerruf) und gekündigte, die bis zum Ende
              noch beliefert werden.
            </li>
            <li>
              MRR: der Betrag der nächsten Lieferung jedes laufenden Abos, auf einen Monat
              umgerechnet (z. B. alle 2 Wochen ≈ 2,17 Lieferungen im Monat). Pausen auf Widerruf
              zählen nicht mit. Beträge brutto.
            </li>
            <li>Prognose: alle Lieferungen, die nach heutigem Stand fällig werden.</li>
            <li>
              Abgang: Kündigung (Monat der Kündigung), Ende der Laufzeit oder Ende nach
              gescheiterter Zahlung. Abwanderung: Abgänge unter den Abos, die am Monatsersten
              liefen.
            </li>
            <li>Monate nach deutscher Zeit; Demo-Abos zählen mit, solange es sie gibt.</li>
          </ul>
        </details>
      </div>
    </>
  );
}
