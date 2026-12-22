import {
  dunningTenants,
  paymentReminderTenants,
  planDunning,
  planPaymentReminders,
  withTenant,
} from "@wawisys/db";
import { db } from "./db";

/**
 * Stündlich (Worker): offene Vorkasse-Bestellungen erinnern bzw. nach der letzten Erinnerung
 * stornieren (Phase O). Nur Firmen mit eingeschalteten Erinnerungen und etwas Fälligem; eine
 * Firma mit Problem hält die anderen nicht auf.
 */
export async function runPaymentReminders(now = new Date()) {
  const summary = { tenants: 0, reminded: 0, cancelled: 0 };
  for (const tenantId of await paymentReminderTenants(db, now)) {
    summary.tenants++;
    try {
      const run = await withTenant(db, tenantId, (tx) => planPaymentReminders(tx, tenantId, now));
      summary.reminded += run.reminded;
      summary.cancelled += run.cancelled;
    } catch (error) {
      console.error(
        `[mahnung] Lauf für ${tenantId} fehlgeschlagen:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  return summary;
}

/**
 * Stündlich (Worker): Mahnungen bei Kauf auf Rechnung (Phase O2) – nur Firmen mit automatischem
 * Mahnwesen und einer offenen, überfälligen Rechnung.
 */
export async function runDunning(now = new Date()) {
  let sent = 0;
  for (const tenantId of await dunningTenants(db, now)) {
    try {
      sent += await withTenant(db, tenantId, (tx) => planDunning(tx, tenantId, now));
    } catch (error) {
      console.error(
        `[mahnung] Mahnlauf für ${tenantId} fehlgeschlagen:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  return sent;
}
