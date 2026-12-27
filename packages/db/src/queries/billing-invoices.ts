import { and, desc, eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  berlinIsoDate,
  formatBillingInvoiceNumber,
  servicePeriod,
  splitGross,
  tariffInvoiceData,
  type BillingSeller,
} from "../billing-invoice-rules.js";
import type { InvoiceParty } from "../invoice-rules.js";
import { billingInvoices, companyProfiles, jobs, memberships, user } from "../schema/index.js";
import type { Subscription } from "./billing.js";

/*
 * Rechnungen von wawisys an die Händler (Sprint T3). Alle Funktionen erwarten withTenant. Jede
 * Zahlung und jede Erstattung ergibt genau einen Beleg – der Anlass (`source_key`) ist eindeutig,
 * Wiederholungen aus Webhook und stündlichem Lauf legen nichts doppelt an.
 */

export type BillingInvoice = typeof billingInvoices.$inferSelect;

export const BILLING_INVOICE_JOB = "billing_invoice";

const paymentKey = (transactionId: string) => `payment:${transactionId}`;

/** Empfänger: Firmenprofil, E-Mail des Inhabers */
async function buyerOf(tx: Tx): Promise<InvoiceParty> {
  const [profile] = await tx.select().from(companyProfiles).limit(1);
  const [owner] = await tx
    .select({ email: user.email, name: user.name })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.role, "owner"))
    .limit(1);
  return {
    name: profile?.legalName || owner?.name || "",
    company: null,
    street: profile?.street ?? "",
    postalCode: profile?.postalCode ?? "",
    city: profile?.city ?? "",
    country: profile?.country ?? "DE",
    email: owner?.email ?? profile?.email ?? null,
  };
}

async function insertDocument(
  tx: Tx,
  tenantId: string,
  values: Omit<
    typeof billingInvoices.$inferInsert,
    "tenantId" | "year" | "number" | "displayNumber" | "filePath"
  >,
): Promise<BillingInvoice> {
  const year = Number(berlinIsoDate(values.issuedAt).slice(0, 4));
  const [{ number } = { number: 0 }] = await tx.execute<{ number: number }>(
    sql`select next_billing_invoice_number(${year}) as number`,
  );
  const displayNumber = formatBillingInvoiceNumber(year, Number(number));
  const [row] = await tx
    .insert(billingInvoices)
    .values({
      ...values,
      tenantId,
      year,
      number: Number(number),
      displayNumber,
      filePath: `billing-invoices/${tenantId}/${displayNumber}.pdf`,
    })
    .returning();
  await tx.insert(jobs).values({
    tenantId,
    type: BILLING_INVOICE_JOB,
    status: "queued",
    payload: { invoiceId: row!.id },
  });
  return row!;
}

/**
 * Rechnung zu einer abgeschlossenen PayPal-Zahlung. null, wenn es sie schon gibt. Die Firma wird
 * gesperrt, damit gleichzeitige Abgleiche nacheinander prüfen.
 */
export async function recordTariffPayment(
  tx: Tx,
  input: {
    tenantId: string;
    subscription: Pick<Subscription, "id" | "plan" | "billing" | "paypalId"> &
      Partial<Pick<Subscription, "aiRuns">>;
    transactionId: string;
    grossCents: number;
    paidAt: Date;
    seller: BillingSeller;
  },
): Promise<BillingInvoice | null> {
  if (input.grossCents <= 0) return null;
  await tx.execute(sql`select 1 from tenants where id = ${input.tenantId} for update`);
  const key = paymentKey(input.transactionId);
  const [existing] = await tx
    .select({ id: billingInvoices.id })
    .from(billingInvoices)
    .where(eq(billingInvoices.sourceKey, key));
  if (existing) return null;
  const amounts = splitGross(input.grossCents);
  const data = tariffInvoiceData({
    seller: input.seller,
    buyer: await buyerOf(tx),
    plan: input.subscription.plan,
    billing: input.subscription.billing,
    aiRuns: input.subscription.aiRuns ?? 0,
    grossCents: input.grossCents,
    paidAt: input.paidAt,
    period: servicePeriod(input.paidAt, input.subscription.billing),
    reference: input.subscription.paypalId ?? input.subscription.id,
  });
  return insertDocument(tx, input.tenantId, {
    subscriptionId: input.subscription.id,
    kind: "invoice",
    sourceKey: key,
    paypalTransactionId: input.transactionId,
    issuedAt: input.paidAt,
    netCents: amounts.net,
    taxCents: amounts.tax,
    grossCents: amounts.gross,
    data,
  });
}

/**
 * Gutschrift zu einer erstatteten Zahlung: der Rest beim Upgrade (T2) oder eine Rückbuchung bei
 * PayPal. Höchstens bis zum noch nicht gutgeschriebenen Betrag der Rechnung. null, wenn der
 * Anlass schon verbucht ist, die Rechnung fehlt oder nichts mehr offen ist.
 */
export async function recordTariffRefund(
  tx: Tx,
  input: {
    tenantId: string;
    transactionId: string;
    /** Eindeutiger Anlass, z. B. `wechsel-<Abo>` oder `rueckbuchung-<Zahlung>` */
    key: string;
    /** null = alles, was noch offen ist */
    grossCents: number | null;
    refundedAt: Date;
    reason: string;
  },
): Promise<BillingInvoice | null> {
  await tx.execute(sql`select 1 from tenants where id = ${input.tenantId} for update`);
  const key = `refund:${input.key}`;
  const [done] = await tx
    .select({ id: billingInvoices.id })
    .from(billingInvoices)
    .where(eq(billingInvoices.sourceKey, key));
  if (done) return null;
  const [invoice] = await tx
    .select()
    .from(billingInvoices)
    .where(eq(billingInvoices.sourceKey, paymentKey(input.transactionId)));
  if (!invoice) return null;
  const [{ credited } = { credited: 0 }] = await tx
    .select({ credited: sql<number>`coalesce(sum(${billingInvoices.grossCents}), 0)::int` })
    .from(billingInvoices)
    .where(and(eq(billingInvoices.creditForId, invoice.id), eq(billingInvoices.kind, "credit")));
  const open = invoice.grossCents - Number(credited);
  const gross = Math.min(open, input.grossCents ?? open);
  if (gross <= 0) return null;
  const amounts = splitGross(gross);
  const service = invoice.data.service!;
  const line = invoice.data.lines[0]!;
  const data = {
    ...invoice.data,
    lines: [{ ...line, unitPrice: gross, lineTotal: gross }],
    taxGroups: [{ rate: line.taxRate, ...amounts }],
    total: amounts,
    payment: { provider: "paypal", paidAt: berlinIsoDate(input.refundedAt) },
    service,
    creditNote: {
      invoiceNumber: invoice.displayNumber,
      invoiceDate: berlinIsoDate(invoice.issuedAt),
      refund: "refunded" as const,
      reason: input.reason,
    },
  };
  return insertDocument(tx, input.tenantId, {
    subscriptionId: invoice.subscriptionId,
    kind: "credit",
    sourceKey: key,
    paypalTransactionId: input.transactionId,
    creditForId: invoice.id,
    issuedAt: input.refundedAt,
    netCents: amounts.net,
    taxCents: amounts.tax,
    grossCents: amounts.gross,
    data,
  });
}

/** Alle Belege der Firma, neueste zuerst (Einstellungen → Abo-Tarif) */
export async function listBillingInvoices(tx: Tx, limit = 100): Promise<BillingInvoice[]> {
  return tx
    .select()
    .from(billingInvoices)
    .orderBy(desc(billingInvoices.issuedAt), desc(billingInvoices.number))
    .limit(limit);
}

export async function getBillingInvoice(tx: Tx, id: string): Promise<BillingInvoice | null> {
  const [row] = await tx.select().from(billingInvoices).where(eq(billingInvoices.id, id));
  return row ?? null;
}

export async function markBillingInvoiceMailed(tx: Tx, id: string, now = new Date()) {
  await tx.update(billingInvoices).set({ mailedAt: now }).where(eq(billingInvoices.id, id));
}

/** Für Weg A (Len, 25.12.): Land und Anschrift der Firma, bevor ein Tarif gebucht wird */
export async function tariffBuyerProfile(tx: Tx) {
  const [profile] = await tx
    .select({
      legalName: companyProfiles.legalName,
      street: companyProfiles.street,
      postalCode: companyProfiles.postalCode,
      city: companyProfiles.city,
      country: companyProfiles.country,
    })
    .from(companyProfiles)
    .limit(1);
  return profile ?? null;
}
