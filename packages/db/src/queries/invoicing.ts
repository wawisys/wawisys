import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  checkInvoiceSettings,
  DEFAULT_INVOICE_SETTINGS,
  type InvoiceSettings,
} from "../dunning-rules.js";
import { customers } from "../schema/customers.js";
import { invoiceSettings } from "../schema/dunning.js";
import { invoices } from "../schema/invoices.js";
import { orders } from "../schema/orders.js";

/*
 * Kauf auf Rechnung (Phase O, Sprint O2): Einstellungen der Firma, Freigabe je Kunde und offene
 * Posten. Eine Rechnungsbestellung ist ab dem Bestellen „zu versenden“ (Status paid) – bezahlt
 * ist sie erst mit `paidAt`. Alle Funktionen erwarten withTenant.
 */

export const INVOICE_PROVIDER = "invoice";

export class InvoiceSettingsError extends Error {}

export async function getInvoiceSettings(tx: Tx): Promise<InvoiceSettings> {
  const [row] = await tx.select().from(invoiceSettings);
  if (!row) return DEFAULT_INVOICE_SETTINGS;
  return {
    enabled: row.enabled,
    termDays: row.termDays,
    autoDunning: row.autoDunning,
    levels: row.levels,
    firstDays: row.firstDays,
    intervalDays: row.intervalDays,
    fee: row.fee,
    interestEnabled: row.interestEnabled,
    baseRate: row.baseRate,
  };
}

/** Wirft InvoiceSettingsError mit deutscher Meldung */
export async function saveInvoiceSettings(
  tx: Tx,
  tenantId: string,
  settings: InvoiceSettings,
): Promise<void> {
  const problem = checkInvoiceSettings(settings);
  if (problem) throw new InvoiceSettingsError(problem);
  const values = { ...settings, updatedAt: new Date() };
  await tx
    .insert(invoiceSettings)
    .values({ tenantId, ...values })
    .onConflictDoUpdate({ target: invoiceSettings.tenantId, set: values });
}

/** Offen = auf Rechnung, nicht bezahlt, nicht storniert, nicht ganz gutgeschrieben (C8) */
export const openInvoice = and(
  eq(orders.paymentProvider, INVOICE_PROVIDER),
  isNull(orders.paidAt),
  inArray(orders.status, ["paid", "shipped"]),
  sql`${orders.credited} < ${orders.total}`,
);

export interface InvoiceCustomer {
  id: string;
  paymentTermDays: number;
  creditLimit: number | null;
  /** Summe der offenen Rechnungen (Cent, mit Mahngebühren, ohne Teilzahlungen und Zinsen) */
  open: number;
}

/**
 * Darf diese Adresse auf Rechnung kaufen? Nur bei eingeschalteter Zahlart und freigegebenem
 * Kunden; sonst null. Das Zahlungsziel ist das des Kunden oder der Standard der Firma.
 */
export async function invoiceCustomer(tx: Tx, email: string): Promise<InvoiceCustomer | null> {
  const settings = await getInvoiceSettings(tx);
  if (!settings.enabled) return null;
  const [customer] = await tx
    .select({
      id: customers.id,
      paymentTermDays: customers.paymentTermDays,
      creditLimit: customers.creditLimit,
    })
    .from(customers)
    .where(
      and(eq(customers.email, email.trim().toLowerCase()), eq(customers.invoiceAllowed, true)),
    );
  if (!customer) return null;
  const [sum] = await tx
    .select({
      open: sql<number>`coalesce(sum(greatest(${orders.total} - ${orders.credited} + ${orders.dunningFees} - ${orders.paidAmount}, 0)), 0)::int`,
    })
    .from(orders)
    .where(and(eq(orders.customerId, customer.id), openInvoice));
  return {
    id: customer.id,
    paymentTermDays: customer.paymentTermDays ?? settings.termDays,
    creditLimit: customer.creditLimit,
    open: sum?.open ?? 0,
  };
}

export interface OpenItem {
  id: string;
  number: number;
  test: boolean;
  customerId: string | null;
  name: string;
  company: string | null;
  email: string;
  total: number;
  /** Gutschriften aus Rücksendungen (C8) – offen ist `total - credited + dunningFees` */
  credited: number;
  dunningFees: number;
  /** Teilzahlungen (O3) */
  paidAmount: number;
  dunningLevel: number;
  dunningAt: Date | null;
  shippedAt: Date | null;
  paymentDueAt: Date | null;
  invoiceNumber: string | null;
}

/** Offene Posten: versendete, unbezahlte Rechnungen, die älteste Fälligkeit zuerst */
export async function listOpenItems(
  tx: Tx,
  options: { includeTest: boolean; limit?: number },
): Promise<OpenItem[]> {
  const rows = await tx
    .select({
      id: orders.id,
      number: orders.number,
      test: orders.test,
      customerId: orders.customerId,
      billingAddress: orders.billingAddress,
      email: orders.email,
      total: orders.total,
      credited: orders.credited,
      dunningFees: orders.dunningFees,
      paidAmount: orders.paidAmount,
      dunningLevel: orders.dunningLevel,
      dunningAt: orders.dunningAt,
      shippedAt: orders.shippedAt,
      paymentDueAt: orders.paymentDueAt,
      invoiceNumber: sql<string | null>`(select i.display_number from invoices i
        where i.order_id = "orders"."id" and i.kind = 'invoice' limit 1)`,
    })
    .from(orders)
    .where(
      and(
        openInvoice,
        eq(orders.status, "shipped"),
        options.includeTest ? undefined : eq(orders.test, false),
      ),
    )
    .orderBy(asc(orders.paymentDueAt), asc(orders.number))
    .limit(options.limit ?? 500);
  return rows.map(({ billingAddress, ...r }) => ({
    ...r,
    name: billingAddress.name,
    company: billingAddress.company ?? null,
  }));
}

/** Letzte Rechnungsnummer einer Bestellung (für Mahnung und Mail) */
export async function invoiceNumberOf(tx: Tx, orderId: string): Promise<string | null> {
  const [row] = await tx
    .select({ number: invoices.displayNumber })
    .from(invoices)
    .where(and(eq(invoices.orderId, orderId), eq(invoices.kind, "invoice")))
    .limit(1);
  return row?.number ?? null;
}
