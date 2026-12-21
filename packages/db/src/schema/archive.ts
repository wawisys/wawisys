import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns.js";
import { customers, type Address } from "./customers.js";
import { tenantId } from "./tenant.js";

export type ArchiveKind = "order" | "invoice" | "credit_note";

export interface ArchiveLine {
  sku: string | null;
  title: string;
  quantity: number;
  /** Brutto je Stück und je Zeile in Cent */
  unitPrice: number;
  total: number;
  taxRate: number | null;
}

/**
 * Archiv aus dem alten System (Phase I): Aufträge, Rechnungen und Gutschriften aus weclapp bzw.
 * plentyONE, nur zum Lesen. Zählt nicht in Umsatz, Bestand, Rechnungsnummern oder DATEV – die
 * Belege sind im alten System gebucht. Erneuter Import aktualisiert über (Quelle, Art, Fremd-ID).
 * Die Original-PDF liegt unter `filePath` im Speicher (nicht öffentlich). RLS in Migration 0100.
 */
export const archivedDocuments = pgTable(
  "archived_documents",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    source: text().$type<"weclapp" | "plenty">().notNull(),
    kind: text().$type<ArchiveKind>().notNull(),
    externalId: text().notNull(),
    /** Beleg- bzw. Auftragsnummer, wie sie im alten System hieß */
    number: text().notNull(),
    date: date({ mode: "string" }).notNull(),
    /** Status im alten System, als Text (z. B. „Versendet“) */
    status: text(),
    /** Fremd-ID des zugehörigen Auftrags (bei Rechnungen und Gutschriften) */
    orderRef: text(),
    /** Fremd-ID des Kunden im alten System */
    customerRef: text(),
    customerId: uuid().references(() => customers.id, { onDelete: "set null" }),
    email: text(),
    name: text().notNull().default(""),
    billingAddress: jsonb().$type<Address>(),
    shippingAddress: jsonb().$type<Address>(),
    lines: jsonb().$type<ArchiveLine[]>().notNull().default([]),
    currency: text().notNull().default("EUR"),
    /** Cent; bei Gutschriften positiv, die Art sagt die Richtung */
    totalGross: integer().notNull(),
    totalNet: integer(),
    totalTax: integer(),
    filePath: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.tenantId, t.source, t.kind, t.externalId),
    index().on(t.tenantId, t.date),
    index().on(t.tenantId, t.customerId),
    check("archived_documents_source", sql`${t.source} in ('weclapp', 'plenty')`),
    check("archived_documents_kind", sql`${t.kind} in ('order', 'invoice', 'credit_note')`),
    check(
      "archived_documents_email_lowercase",
      sql`${t.email} is null or ${t.email} = lower(${t.email})`,
    ),
  ],
);
