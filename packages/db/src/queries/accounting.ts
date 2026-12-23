import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import type { AccountingSettings, Period } from "../datev.js";
import { accountingSettings, customers, invoices, orders } from "../schema/index.js";
import type { Invoice } from "./invoices.js";

/* Buchhaltung (Sprint H2). Alle Funktionen erwarten withTenant. */

export async function getAccountingSettings(tx: Tx): Promise<AccountingSettings | null> {
  const [row] = await tx.select().from(accountingSettings);
  if (!row) return null;
  return {
    consultantNumber: row.consultantNumber,
    clientNumber: row.clientNumber,
    chart: row.chart,
    accountLength: row.accountLength,
    fiscalYearStart: row.fiscalYearStart,
    debtorMode: row.debtorMode,
    collectiveDebtor: row.collectiveDebtor,
    revenueAccounts: row.revenueAccounts,
  };
}

export async function saveAccountingSettings(
  tx: Tx,
  tenantId: string,
  settings: AccountingSettings,
): Promise<void> {
  await tx
    .insert(accountingSettings)
    .values({ tenantId, ...settings })
    .onConflictDoUpdate({ target: accountingSettings.tenantId, set: settings });
}

/** Echte Rechnungen und Gutschriften (keine Tests) mit Belegdatum im Zeitraum, Berliner Tage */
export async function invoicesInPeriod(
  tx: Tx,
  period: Period,
): Promise<(Invoice & { customerNumber: number | null })[]> {
  const day = sql`(${invoices.issuedAt} at time zone 'Europe/Berlin')::date`;
  const rows = await tx
    .select({ invoice: invoices, customerNumber: customers.number })
    .from(invoices)
    .innerJoin(orders, eq(orders.id, invoices.orderId))
    .leftJoin(customers, eq(customers.id, orders.customerId))
    .where(
      and(
        eq(invoices.test, false),
        sql`${day} between ${period.from}::date and ${period.to}::date`,
      ),
    )
    // Erst Rechnungen, dann Gutschriften (C8), jeweils nach Nummer
    .orderBy(asc(invoices.kind), asc(invoices.number));
  return rows.map((r) => ({ ...r.invoice, customerNumber: r.customerNumber ?? null }));
}
