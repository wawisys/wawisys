import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  formatInvoiceNumber,
  missingInvoiceFields,
  type InvoiceData,
  type InvoiceParty,
} from "../invoice-rules.js";
import { taxGroups } from "../order-rules.js";
import { companyProfiles, invoices, type Address } from "../schema/index.js";
import { getOrder } from "./orders.js";

/* Rechnungen. Alle Funktionen erwarten withTenant. */

export type Invoice = typeof invoices.$inferSelect;

export class InvoiceError extends Error {}

export async function getInvoiceForOrder(tx: Tx, orderId: string): Promise<Invoice | null> {
  const [row] = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.orderId, orderId), eq(invoices.kind, "invoice")));
  return row ?? null;
}

function party(address: Address, email?: string | null): InvoiceParty {
  return {
    name: address.name,
    company: address.company ?? null,
    street: address.street,
    street2: address.street2 ?? null,
    postalCode: address.postalCode,
    city: address.city,
    country: address.country,
    email: email ?? null,
  };
}

const isoDate = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

/**
 * Rechnung zu einer versendeten Bestellung anlegen (oder die vorhandene zurückgeben). Friert
 * Firma, Käufer, Positionen und Steuer ein und vergibt die nächste Nummer – Testbestellungen in
 * eigener Reihe. Wirft InvoiceError, wenn Pflichtangaben fehlen. Die PDF schreibt der Aufrufer
 * nach `filePath` (apps/admin/src/lib/invoice-pdf.ts).
 */
export async function createInvoice(tx: Tx, tenantId: string, orderId: string): Promise<Invoice> {
  const existing = await getInvoiceForOrder(tx, orderId);
  if (existing) return existing;
  const order = await getOrder(tx, orderId);
  if (!order) throw new InvoiceError("Bestellung nicht gefunden.");
  if (order.status !== "shipped" || !order.shippedAt) {
    throw new InvoiceError("Rechnungen entstehen beim Versand.");
  }
  const [company] = await tx.select().from(companyProfiles);
  const missing = missingInvoiceFields(company ?? null);
  if (missing.length > 0 || !company) {
    throw new InvoiceError(`Im Firmenprofil fehlt: ${missing.join(", ")}.`);
  }

  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`invoice_number:${tenantId}`}))`);
  const [max] = await tx
    .select({ n: sql<number | null>`max(${invoices.number})` })
    .from(invoices)
    .where(and(eq(invoices.kind, "invoice"), eq(invoices.test, order.test)));
  const number = (max?.n ?? 0) + 1;
  const displayNumber = formatInvoiceNumber(number, order.test);

  // Rabattcode (P2): Steuer auf den Betrag nach Rabatt, je Satz anteilig
  const groups = taxGroups(
    order.items.map((i) => ({ lineTotal: i.lineTotal - i.discount, taxRate: i.taxRate })),
    order.shippingCost,
  );
  const data: InvoiceData = {
    seller: {
      name: company.legalName,
      street: company.street!,
      postalCode: company.postalCode!,
      city: company.city!,
      country: company.country,
      email: company.email,
      phone: company.phone,
      vatId: company.vatId,
      taxNumber: company.taxNumber,
      bankAccountHolder: company.bankAccountHolder,
      iban: company.iban,
      bic: company.bic,
    },
    buyer: party(order.billingAddress, order.email),
    shipTo: party(order.shippingAddress),
    orderNumber: order.number,
    orderDate: isoDate(order.createdAt),
    deliveryDate: isoDate(order.shippedAt),
    lines: order.items.map((i) => ({
      sku: i.sku,
      title: i.title,
      label: i.label,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.lineTotal,
      taxRate: i.taxRate,
    })),
    shipping: { label: `Versand (${order.shippingZone ?? "Standard"})`, gross: order.shippingCost },
    discount: order.discountCode ? { code: order.discountCode, gross: order.discount } : null,
    taxGroups: groups,
    total: {
      gross: order.total,
      tax: groups.reduce((a, g) => a + g.tax, 0),
      net: groups.reduce((a, g) => a + g.net, 0),
    },
    smallBusiness: order.smallBusiness,
    payment: {
      provider: order.paymentProvider,
      paidAt: order.paidAt ? isoDate(order.paidAt) : null,
      ...(order.paymentDueAt ? { dueDate: isoDate(order.paymentDueAt) } : {}),
    },
  };
  const [invoice] = await tx
    .insert(invoices)
    .values({
      tenantId,
      orderId,
      test: order.test,
      number,
      displayNumber,
      data,
      filePath: `invoices/${tenantId}/${displayNumber}.pdf`,
    })
    .returning();
  return invoice!;
}
