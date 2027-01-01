import { and, asc, desc, eq, getTableColumns, ilike, or, sql, type SQL } from "drizzle-orm";
import { checkCustomerTerms } from "../dunning-rules.js";
import type { Tx } from "../client.js";
import { customers, type Address } from "../schema/index.js";
import { customerIsMember } from "./membership.js";
import { anonymizeQuestions } from "./product-questions.js";
import { deleteRestockAlertsOf } from "./restock.js";
import { anonymizeReviews, type ReviewImage } from "./reviews.js";
import { enqueueEvent } from "./webhooks.js";

/* Kunden. Alle Funktionen erwarten eine Transaktion aus withTenant. */

export type Customer = typeof customers.$inferSelect;

export interface CustomerInput {
  email: string | null;
  firstName: string;
  lastName: string;
  company: string | null;
  phone: string | null;
  billingAddress: Address | null;
  shippingAddress: Address | null;
  note: string;
}

export const FIRST_CUSTOMER_NUMBER = 10001;

/** Spalten mit `member` aus den Abos von jetzt (S8) statt der letzten Meldung */
function withMember(now = new Date()) {
  return {
    ...getTableColumns(customers),
    member: customerIsMember(now),
    // Der Passwort-Hash des Kundenkontos (C11) verlässt customer-account.ts nie – nicht in Admin, API oder Export
    passwordHash: sql<string | null>`null`,
  };
}

export async function listCustomers(
  tx: Tx,
  q?: string,
  limit = 200,
  offset = 0,
  /** Nur Mitglieder (S8) */
  filter: { members?: boolean } = {},
): Promise<Customer[]> {
  let where: SQL | undefined;
  const term = q?.trim();
  if (term) {
    const pattern = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where = or(
      ilike(customers.email, pattern),
      ilike(customers.firstName, pattern),
      ilike(customers.lastName, pattern),
      ilike(customers.company, pattern),
      sql`${customers.firstName} || ' ' || ${customers.lastName} ilike ${pattern}`,
      sql`${customers.number}::text = ${term}`,
    );
  }
  const now = new Date();
  // ID als Zweitschlüssel: Importierte Kunden teilen sich oft den Zeitpunkt, Blättern bleibt so stabil
  return tx
    .select(withMember(now))
    .from(customers)
    .where(and(where, filter.members ? customerIsMember(now) : undefined))
    .orderBy(desc(customers.createdAt), asc(customers.id))
    .limit(limit)
    .offset(offset);
}

export async function listAllCustomers(tx: Tx): Promise<Customer[]> {
  return tx.select(withMember()).from(customers).orderBy(asc(customers.number));
}

export async function getCustomer(tx: Tx, id: string): Promise<Customer | null> {
  const [row] = await tx.select(withMember()).from(customers).where(eq(customers.id, id));
  return row ?? null;
}

/**
 * Neuer Kunde mit der nächsten Kundennummer. Die Sperre je Tenant (pg_advisory_xact_lock) gilt
 * bis zum Ende der Transaktion – zwei gleichzeitige Anlagen bekommen nie dieselbe Nummer.
 */
export async function createCustomer(
  tx: Tx,
  tenantId: string,
  input: CustomerInput,
): Promise<Customer> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`customer_number:${tenantId}`}))`);
  const [max] = await tx
    .select({ n: sql<number | null>`max(${customers.number})` })
    .from(customers);
  const number = Math.max((max?.n ?? 0) + 1, FIRST_CUSTOMER_NUMBER);
  const [row] = await tx
    .insert(customers)
    .values({ tenantId, number, ...input })
    .returning();
  await enqueueEvent(tx, tenantId, "customer.updated", { customer_id: row!.id, created: true });
  return row!;
}

export async function updateCustomer(tx: Tx, id: string, input: CustomerInput): Promise<boolean> {
  const rows = await tx
    .update(customers)
    .set(input)
    .where(eq(customers.id, id))
    .returning({ id: customers.id, tenantId: customers.tenantId });
  const row = rows[0];
  if (row)
    await enqueueEvent(tx, row.tenantId, "customer.updated", { customer_id: id, created: false });
  return Boolean(row);
}

export class CustomerTermsError extends Error {}

export interface CustomerInvoiceTerms {
  invoiceAllowed: boolean;
  /** null = Standard der Firma */
  paymentTermDays: number | null;
  /** Cent; null = ohne Limit */
  creditLimit: number | null;
}

/** Kauf auf Rechnung für den Kunden freigeben oder sperren (O2). Wirft CustomerTermsError. */
export async function setCustomerInvoiceTerms(
  tx: Tx,
  id: string,
  terms: CustomerInvoiceTerms,
): Promise<boolean> {
  const problem = checkCustomerTerms(terms);
  if (problem) throw new CustomerTermsError(problem);
  const rows = await tx
    .update(customers)
    .set({ ...terms, updatedAt: new Date() })
    .where(eq(customers.id, id))
    .returning({ id: customers.id, email: customers.email });
  if (rows[0] && terms.invoiceAllowed && !rows[0].email)
    throw new CustomerTermsError("Für Kauf auf Rechnung braucht der Kunde eine E-Mail-Adresse.");
  return Boolean(rows[0]);
}

/**
 * Kunden löschen; seine Bewertungen bleiben anonymisiert (R3). `removed` = Fotos unbestätigter
 * Bewertungen, deren Dateien der Aufrufer löschen soll.
 */
export async function deleteCustomer(tx: Tx, id: string): Promise<{ removed: ReviewImage[] }> {
  const [row] = await tx.delete(customers).where(eq(customers.id, id)).returning({
    email: customers.email,
    tenantId: customers.tenantId,
    number: customers.number,
  });
  // Eigene Apps (F1) müssen ihre Kopie löschen; ohne E-Mail, damit der Job keine Daten aufhebt
  if (row)
    await enqueueEvent(tx, row.tenantId, "customer.redact", {
      customer_id: id,
      customer_number: row.number,
    });
  if (!row?.email) return { removed: [] };
  await anonymizeQuestions(tx, row.email);
  await deleteRestockAlertsOf(tx, row.email);
  return { removed: (await anonymizeReviews(tx, row.email)).removed };
}

/** Gibt es die E-Mail schon bei einem anderen Kunden? */
export async function customerEmailTaken(
  tx: Tx,
  email: string,
  exceptId?: string,
): Promise<boolean> {
  const rows = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.email, email.toLowerCase()));
  return rows.some((r) => r.id !== exceptId);
}
