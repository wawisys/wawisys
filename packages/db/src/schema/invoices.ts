import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { InvoiceData } from "../invoice-rules.js";
import { createdAt } from "./columns.js";
import { orders } from "./orders.js";
import { tenantId } from "./tenant.js";

/**
 * Rechnungen (Sprint C5). Alle Angaben werden beim Erstellen eingefroren (`data`) und als PDF
 * abgelegt (`filePath` im Speicher, nicht öffentlich) – spätere Änderungen an Firma, Artikel oder
 * Bestellung ändern eine Rechnung nicht. Nummern fortlaufend je Tenant, Tests in eigener Reihe.
 *
 * Gutschriften (Sprint C8) stehen als eigene Belegart in derselben Tabelle: `kind = 'credit_note'`,
 * eigener Nummernkreis (GS-…), Bezug auf die korrigierte Rechnung. Je Bestellung gibt es höchstens
 * eine Rechnung, aber beliebig viele Gutschriften.
 */
export const INVOICE_KINDS = ["invoice", "credit_note"] as const;
export type InvoiceKind = (typeof INVOICE_KINDS)[number];

export const invoices = pgTable(
  "invoices",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid().notNull(),
    kind: text().$type<InvoiceKind>().notNull().default("invoice"),
    /** Gutschrift: die Rechnung, die sie korrigiert */
    correctsInvoiceId: uuid(),
    test: boolean().notNull().default(false),
    number: integer().notNull(),
    displayNumber: text().notNull(),
    issuedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    data: jsonb().$type<InvoiceData>().notNull(),
    filePath: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("invoices_id_tenant").on(t.id, t.tenantId),
    uniqueIndex("invoices_number").on(t.tenantId, t.kind, t.test, t.number),
    uniqueIndex("invoices_one_per_order")
      .on(t.orderId)
      .where(sql`${t.kind} = 'invoice'`),
    check(
      "invoices_kind",
      sql`(${t.kind} = 'invoice' and ${t.correctsInvoiceId} is null)
        or (${t.kind} = 'credit_note' and ${t.correctsInvoiceId} is not null)`,
    ),
    foreignKey({
      name: "invoices_order_same_tenant",
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
    }),
    foreignKey({
      name: "invoices_corrects_same_tenant",
      columns: [t.correctsInvoiceId, t.tenantId],
      foreignColumns: [t.id, t.tenantId],
    }),
  ],
);
