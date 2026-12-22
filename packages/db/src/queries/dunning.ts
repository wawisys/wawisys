import { and, eq, isNull, lte, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import {
  checkReminderSettings,
  DEFAULT_REMINDER_SETTINGS,
  nextReminderStep,
  reminderCount,
  type ReminderSettings,
} from "../dunning-rules.js";
import { paymentReminderSettings } from "../schema/dunning.js";
import { jobs } from "../schema/jobs.js";
import { orders } from "../schema/orders.js";
import { cancelOrder, MAIL_JOB } from "./orders.js";

/*
 * Zahlungserinnerungen bei Vorkasse (Phase O, Sprint O1). Der stündliche Worker erinnert offene
 * Vorkasse-Bestellungen und storniert sie auf Wunsch nach der letzten Erinnerung. Verlängerungen
 * von Abos im Rechnungsmodus haben ihre eigene Erinnerung (S3) und bleiben außen vor.
 */

export const PAYMENT_REMINDER_MAIL = "payment_reminder";
export const PAYMENT_CANCELLED_MAIL = "payment_cancelled";

export class ReminderError extends Error {}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function getReminderSettings(tx: Tx): Promise<ReminderSettings> {
  const [row] = await tx.select().from(paymentReminderSettings);
  if (!row) return DEFAULT_REMINDER_SETTINGS;
  return {
    enabled: row.enabled,
    firstDays: row.firstDays,
    secondDays: row.secondDays,
    cancelDays: row.cancelDays,
  };
}

/** Wirft ReminderError mit deutscher Meldung */
export async function saveReminderSettings(
  tx: Tx,
  tenantId: string,
  settings: ReminderSettings,
): Promise<void> {
  const problem = checkReminderSettings(settings);
  if (problem) throw new ReminderError(problem);
  const values = { ...settings, updatedAt: new Date() };
  await tx
    .insert(paymentReminderSettings)
    .values({ tenantId, ...values })
    .onConflictDoUpdate({ target: paymentReminderSettings.tenantId, set: values });
}

/** Worker: Firmen mit eingeschalteten Erinnerungen und einer fälligen Bestellung (nur Kennungen) */
export async function paymentReminderTenants(db: Executor, now: Date): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(
    sql`select payment_reminder_tenants(${now.toISOString()}::timestamptz) as id`,
  );
  return rows.map((r) => r.id);
}

/** Offen, Vorkasse, keine Abo-Verlängerung – nur solche Bestellungen werden erinnert */
const remindable = and(
  eq(orders.status, "new"),
  eq(orders.paymentProvider, "prepayment"),
  isNull(orders.subscriptionContractId),
);

async function enqueueMail(
  tx: Tx,
  tenantId: string,
  payload: { template: string; orderId: string; last?: boolean },
) {
  await tx.insert(jobs).values({ tenantId, type: MAIL_JOB, status: "queued", payload });
}

async function remind(
  tx: Tx,
  tenantId: string,
  order: { id: string; paymentReminders: number },
  last: boolean,
  settings: ReminderSettings,
  now: Date,
) {
  await tx
    .update(orders)
    .set({
      paymentReminders: Math.min(order.paymentReminders + 1, reminderCount(settings)),
      paymentRemindedAt: now,
      updatedAt: now,
    })
    .where(eq(orders.id, order.id));
  await enqueueMail(tx, tenantId, { template: PAYMENT_REMINDER_MAIL, orderId: order.id, last });
}

/**
 * Zahlungserinnerung von Hand (Bestellung → „Zahlungserinnerung senden“): die nächste Stufe,
 * nach der letzten deren Wiederholung – das verschiebt auch den Storno-Termin. Wirft
 * ReminderError, wenn die Bestellung nicht offen per Vorkasse ist.
 */
export async function sendPaymentReminder(
  tx: Tx,
  tenantId: string,
  orderId: string,
  now = new Date(),
): Promise<{ last: boolean }> {
  const [order] = await tx
    .select({ id: orders.id, paymentReminders: orders.paymentReminders })
    .from(orders)
    .where(and(eq(orders.id, orderId), remindable))
    .for("update");
  if (!order) throw new ReminderError("Erinnern geht nur bei offenen Bestellungen per Vorkasse.");
  const settings = await getReminderSettings(tx);
  const last = settings.enabled && order.paymentReminders + 1 >= reminderCount(settings);
  await remind(tx, tenantId, order, last, settings, now);
  return { last };
}

export interface ReminderRun {
  reminded: number;
  cancelled: number;
}

/**
 * Ein Lauf für die Firma im Kontext. Sperrt die Bestellungen mit SKIP LOCKED – ein zweiter
 * Worker überspringt sie, und ein Zahlungseingang dazwischen wartet auf diesen Lauf.
 */
export async function planPaymentReminders(
  tx: Tx,
  tenantId: string,
  now = new Date(),
): Promise<ReminderRun> {
  const run: ReminderRun = { reminded: 0, cancelled: 0 };
  const settings = await getReminderSettings(tx);
  if (!settings.enabled) return run;
  const due = await tx
    .select({
      id: orders.id,
      createdAt: orders.createdAt,
      paymentReminders: orders.paymentReminders,
      paymentRemindedAt: orders.paymentRemindedAt,
    })
    .from(orders)
    .where(
      and(remindable, lte(orders.createdAt, new Date(now.getTime() - settings.firstDays * DAY_MS))),
    )
    .for("update", { skipLocked: true });
  for (const order of due) {
    const step = nextReminderStep(
      settings,
      {
        createdAt: order.createdAt,
        sent: order.paymentReminders,
        remindedAt: order.paymentRemindedAt,
      },
      now,
    );
    if (!step) continue;
    if (step.kind === "remind") {
      await remind(tx, tenantId, order, step.last, settings, now);
      run.reminded++;
    } else if (await cancelOrder(tx, tenantId, order.id)) {
      await enqueueMail(tx, tenantId, { template: PAYMENT_CANCELLED_MAIL, orderId: order.id });
      run.cancelled++;
    }
  }
  return run;
}
