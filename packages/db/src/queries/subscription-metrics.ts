import type { Tx } from "../client.js";
import { subscriptionContracts } from "../schema/index.js";
import {
  addMonths,
  cohorts,
  deliveriesPerMonth,
  monthKey,
  monthlySeries,
  reasonCounts,
  type CohortRow,
  type MetricsContract,
  type MonthRow,
} from "../subscription-metrics.js";
import { projectDeliveries } from "./subscription-planning.js";
import { renewalQuote } from "./subscription-renewals.js";

/* Kennzahlen der Kundenabos (Sprint S9, Schritt 1) – Regeln in subscription-metrics.ts */

export interface SubscriptionMetrics {
  /** Laufende Abos (aktiv, pausiert mit Datum, gekündigt bis zum Ende) */
  running: number;
  /** Davon pausiert */
  paused: number;
  /** Monatlicher wiederkehrender Umsatz, Cent brutto */
  mrr: number;
  /** Umsatz aus Abo-Lieferungen der nächsten 30 bzw. 90 Tage, Cent brutto */
  forecast30: number;
  forecast90: number;
  months: MonthRow[];
  cohorts: CohortRow[];
  reasons: { reason: string; count: number }[];
}

const DAY = 24 * 60 * 60 * 1000;

export async function subscriptionMetrics(tx: Tx, now = new Date()): Promise<SubscriptionMetrics> {
  const rows = await tx.select().from(subscriptionContracts);
  const contracts: MetricsContract[] = rows;

  // MRR: nächste Lieferung jedes laufenden Abos auf einen Monat umgerechnet. Pause auf Widerruf und
  // Abos ohne nächsten Termin bringen gerade keinen Umsatz.
  const running = rows.filter(
    (c) => c.status === "active" || c.status === "paused" || c.status === "cancelled",
  );
  let mrr = 0;
  for (const contract of running) {
    if (!contract.nextAt || (contract.status === "paused" && !contract.pausedUntil)) continue;
    const quote = await renewalQuote(tx, contract);
    if (quote.total === null) continue;
    mrr +=
      quote.total * deliveriesPerMonth(contract.terms.intervalUnit, contract.terms.intervalCount);
  }

  const sum = (list: { total: number | null }[]) => list.reduce((s, d) => s + (d.total ?? 0), 0);
  const in90 = await projectDeliveries(tx, new Date(now.getTime() + 90 * DAY));
  const until30 = now.getTime() + 30 * DAY;

  return {
    running: running.length,
    paused: running.filter((c) => c.status === "paused").length,
    mrr: Math.round(mrr),
    forecast30: sum(in90.filter((d) => d.date.getTime() <= until30)),
    forecast90: sum(in90),
    months: monthlySeries(contracts, 12, now),
    cohorts: cohorts(contracts, 12, now),
    reasons: reasonCounts(contracts, addMonths(monthKey(now), -11)),
  };
}
