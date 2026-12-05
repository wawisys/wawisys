import {
  boolean,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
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
 */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid().notNull(),
    test: boolean().notNull().default(false),
    number: integer().notNull(),
    displayNumber: text().notNull(),
    issuedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    data: jsonb().$type<InvoiceData>().notNull(),
    filePath: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.tenantId, t.test, t.number),
    uniqueIndex().on(t.orderId),
    foreignKey({
      name: "invoices_order_same_tenant",
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
    }),
  ],
);
