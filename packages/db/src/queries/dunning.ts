import { and, asc, eq, isNull, lt, lte, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import {
  checkReminderSettings,
  DEFAULT_REMINDER_SETTINGS,
  nextReminderStep,
  reminderCount,
  type ReminderSettings,
  dunningDeadline,
  dunningFee,
  dunningLabel,
  nextDunningLevel,
} from "../dunning-rules.js";
import { dunningNotices, paymentReminderSettings } from "../schema/dunning.js";
import { jobs } from "../schema/jobs.js";
import { orders } from "../schema/orders.js";
import { companyProfiles } from "../schema/tenant.js";
import type { Address } from "../schema/customers.js";
import { invoices } from "../schema/invoices.js";
import { getInvoiceSettings, openInvoice } from "./invoicing.js";
import { invoiceStates } from "./invoice-payments.js";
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

/*
 * Mahnwesen bei Kauf auf Rechnung (Phase O, Sprint O2). Jede Mahnung ist eine Zeile in
 * `dunning_notices`; daraus entsteht das Mahn-PDF, das die Mail (Job) anhängt.
 */

export const DUNNING_MAIL = "dunning_notice";

export class DunningError extends Error {}

export type DunningNotice = typeof dunningNotices.$inferSelect;

/** Berliner Kalendertag als YYYY-MM-DD */
const berlinDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

/** Versendet, auf Rechnung, unbezahlt – nur solche Bestellungen werden gemahnt */
const dunnable = and(openInvoice, eq(orders.status, "shipped"));

async function issueNotice(
  tx: Tx,
  tenantId: string,
  order: {
    id: string;
    total: number;
    credited: number;
    dunningLevel: number;
    dunningFees: number;
    billingAddress: Address;
  },
  now: Date,
  manual: boolean,
): Promise<DunningNotice> {
  const settings = await getInvoiceSettings(tx);
  const level = order.dunningLevel + 1;
  const fee = dunningFee(settings, level);
  const fees = order.dunningFees + fee;
  // Teilzahlungen und Zinsen bis heute (O3); die Gebühr dieser Stufe kommt dazu
  const state = (await invoiceStates(tx, [order], now, settings)).get(order.id)!;
  const [notice] = await tx
    .insert(dunningNotices)
    .values({
      tenantId,
      orderId: order.id,
      level,
      label: dunningLabel(level, settings.levels),
      fee,
      fees,
      paid: state.paid,
      // Alle Zinsen bis heute; so ergibt die Mahnung Posten für Posten den offenen Betrag
      interest: state.interestTotal,
      amount: Math.max(0, order.total - order.credited + fees + state.interestTotal - state.paid),
      deadline: berlinDay(dunningDeadline(settings, now)),
      manual,
      createdAt: now,
    })
    .returning();
  await tx
    .update(orders)
    .set({ dunningLevel: level, dunningAt: now, dunningFees: fees, updatedAt: now })
    .where(eq(orders.id, order.id));
  await tx.insert(jobs).values({
    tenantId,
    type: MAIL_JOB,
    status: "queued",
    payload: { template: DUNNING_MAIL, orderId: order.id, noticeId: notice!.id },
  });
  return notice!;
}

/**
 * Mahnung von Hand (offene Posten oder Bestellung): die nächste Stufe. Wirft DunningError, wenn
 * die Rechnung nicht offen ist oder alle Stufen verschickt sind.
 */
export async function sendDunningNotice(
  tx: Tx,
  tenantId: string,
  orderId: string,
  now = new Date(),
): Promise<DunningNotice> {
  const [order] = await tx
    .select({
      id: orders.id,
      total: orders.total,
      credited: orders.credited,
      dunningLevel: orders.dunningLevel,
      dunningFees: orders.dunningFees,
      billingAddress: orders.billingAddress,
    })
    .from(orders)
    .where(and(eq(orders.id, orderId), dunnable))
    .for("update");
  if (!order) throw new DunningError("Mahnen geht nur bei versendeten, offenen Rechnungen.");
  const settings = await getInvoiceSettings(tx);
  if (order.dunningLevel >= settings.levels)
    throw new DunningError("Alle Mahnstufen sind verschickt.");
  return issueNotice(tx, tenantId, order, now, true);
}

/** Worker: Firmen mit automatischem Mahnwesen und einer möglicherweise fälligen Rechnung */
export async function dunningTenants(db: Executor, now: Date): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(
    sql`select dunning_tenants(${now.toISOString()}::timestamptz) as id`,
  );
  return rows.map((r) => r.id);
}

/** Ein Lauf für die Firma im Kontext (SKIP LOCKED wie bei den Vorkasse-Erinnerungen) */
export async function planDunning(tx: Tx, tenantId: string, now = new Date()): Promise<number> {
  const settings = await getInvoiceSettings(tx);
  if (!settings.autoDunning) return 0;
  const due = await tx
    .select({
      id: orders.id,
      total: orders.total,
      credited: orders.credited,
      dunningLevel: orders.dunningLevel,
      dunningFees: orders.dunningFees,
      dunningAt: orders.dunningAt,
      paymentDueAt: orders.paymentDueAt,
      billingAddress: orders.billingAddress,
    })
    .from(orders)
    .where(
      and(
        dunnable,
        lt(orders.dunningLevel, settings.levels),
        lte(orders.paymentDueAt, new Date(now.getTime() - settings.firstDays * DAY_MS)),
      ),
    )
    .for("update", { skipLocked: true });
  let sent = 0;
  for (const order of due) {
    const level = nextDunningLevel(
      settings,
      { dueAt: order.paymentDueAt, level: order.dunningLevel, dunningAt: order.dunningAt },
      now,
    );
    if (level === null) continue;
    await issueNotice(tx, tenantId, order, now, false);
    sent++;
  }
  return sent;
}

export async function listDunningNotices(tx: Tx, orderId: string): Promise<DunningNotice[]> {
  return tx
    .select()
    .from(dunningNotices)
    .where(eq(dunningNotices.orderId, orderId))
    .orderBy(asc(dunningNotices.createdAt));
}

export async function getDunningNotice(tx: Tx, id: string): Promise<DunningNotice | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [row] = await tx.select().from(dunningNotices).where(eq(dunningNotices.id, id));
  return row ?? null;
}

/** Alles für das Mahn-PDF (O2) */
export interface DunningLetter {
  notice: DunningNotice;
  /** Gebühren der früheren Stufen, die die Mahnung einzeln aufführt */
  earlier: { label: string; fee: number; createdAt: Date }[];
  seller: {
    name: string;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    email: string | null;
    phone: string | null;
    vatId: string | null;
    taxNumber: string | null;
    bankAccountHolder: string | null;
    iban: string | null;
    bic: string | null;
  };
  order: {
    number: number;
    test: boolean;
    total: number;
    /** Gutschriften aus Rücksendungen (C8), mindern den offenen Betrag */
    credited: number;
    billingAddress: Address;
    email: string;
    paymentDueAt: Date | null;
  };
  invoice: { number: string; issuedAt: Date } | null;
  /** Verzugszinsen (O3): Satz in Prozent pro Jahr und Beginn; null = keine */
  interest: { rate: number; from: Date } | null;
}

export async function dunningLetter(
  tx: Tx,
  noticeId: string,
  fallbackName: string,
): Promise<DunningLetter | null> {
  const notice = await getDunningNotice(tx, noticeId);
  if (!notice) return null;
  const [order] = await tx.select().from(orders).where(eq(orders.id, notice.orderId));
  if (!order) return null;
  const [p] = await tx.select().from(companyProfiles);
  const [invoice] = await tx
    .select({ number: invoices.displayNumber, issuedAt: invoices.issuedAt })
    .from(invoices)
    .where(and(eq(invoices.orderId, order.id), eq(invoices.kind, "invoice")))
    .limit(1);
  const earlier = (await listDunningNotices(tx, order.id))
    .filter((n) => n.createdAt < notice.createdAt && n.fee > 0)
    .map((n) => ({ label: n.label, fee: n.fee, createdAt: n.createdAt }));
  return {
    notice,
    earlier,
    seller: {
      name: p?.legalName || fallbackName,
      street: p?.street ?? null,
      postalCode: p?.postalCode ?? null,
      city: p?.city ?? null,
      email: p?.email ?? null,
      phone: p?.phone ?? null,
      vatId: p?.vatId ?? null,
      taxNumber: p?.taxNumber ?? null,
      bankAccountHolder: p?.bankAccountHolder ?? null,
      iban: p?.iban ?? null,
      bic: p?.bic ?? null,
    },
    order: {
      number: order.number,
      test: order.test,
      total: order.total,
      credited: order.credited,
      billingAddress: order.billingAddress,
      email: order.email,
      paymentDueAt: order.paymentDueAt,
    },
    invoice: invoice ?? null,
    interest: await (async () => {
      if (notice.interest <= 0) return null;
      const state = (await invoiceStates(tx, [order], notice.createdAt)).get(order.id);
      return state?.rate && state.interestFrom
        ? { rate: state.rate, from: state.interestFrom }
        : null;
    })(),
  };
}
