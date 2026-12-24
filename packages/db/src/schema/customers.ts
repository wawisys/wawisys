import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns.js";
import { customerGroups } from "./customer-groups.js";
import { tenantId } from "./tenant.js";

/** Postanschrift (Rechnung oder Lieferung). Land als ISO-Code (DE, AT, CH, …). */
export interface Address {
  name: string;
  company?: string;
  street: string;
  street2?: string;
  postalCode: string;
  city: string;
  country: string;
}

/**
 * Kunden (Sprint B5). Ab Sprint C3 entstehen sie auch automatisch aus Bestellungen (Gastkauf).
 * Kundennummer fortlaufend je Tenant ab 10001 – für Rechnungen und den späteren DATEV-Export.
 * E-Mail klein geschrieben und je Tenant eindeutig (wenn vorhanden).
 */
export const customers = pgTable(
  "customers",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    number: integer().notNull(),
    email: text(),
    firstName: text().notNull().default(""),
    lastName: text().notNull().default(""),
    company: text(),
    phone: text(),
    billingAddress: jsonb().$type<Address>(),
    /** null = wie Rechnungsadresse */
    shippingAddress: jsonb().$type<Address>(),
    note: text().notNull().default(""),
    /**
     * Mitglied laut letzter Meldung (S8) – nur, um Änderungen per Webhook zu melden. Ob jemand
     * gerade Mitglied ist, rechnet `isMember` aus den Abos.
     */
    member: boolean().notNull().default(false),
    /**
     * Kauf auf Rechnung (Phase O2): nur freigegebene Kunden. Zahlungsziel in Tagen (null =
     * Standard der Firma) und Kreditlimit in Cent für alle offenen Rechnungen (null = ohne)
     */
    invoiceAllowed: boolean().notNull().default(false),
    paymentTermDays: integer(),
    creditLimit: integer(),
    /**
     * Kundenkonto im Shop (Sprint C11): Passwort als Argon2id-Hash (`passwords.ts`), null = kein
     * Passwort (Gast oder nur Anmeldelink). `passwordSetAt` zeigt der Admin als „Konto seit“.
     */
    passwordHash: text(),
    passwordSetAt: timestamp({ withTimezone: true }),
    /** B2B-Preise (C12): Kundengruppe; null = Preise für alle */
    customerGroupId: uuid(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.tenantId, t.number),
    uniqueIndex().on(t.tenantId, t.email),
    index().on(t.tenantId, t.lastName),
    index().on(t.tenantId, t.customerGroupId),
    foreignKey({
      name: "customers_group_same_tenant",
      columns: [t.customerGroupId, t.tenantId],
      foreignColumns: [customerGroups.id, customerGroups.tenantId],
    }),
    check("customers_email_lowercase", sql`${t.email} is null or ${t.email} = lower(${t.email})`),
    check(
      "customers_invoice_terms",
      sql`(${t.paymentTermDays} is null or ${t.paymentTermDays} between 0 and 120) and (${t.creditLimit} is null or ${t.creditLimit} >= 0)`,
    ),
    check(
      "customers_has_name",
      sql`${t.email} is not null or ${t.lastName} <> '' or ${t.company} is not null`,
    ),
  ],
);
