import {
  foreignKey,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { updatedAt } from "./columns.js";
import { orders } from "./orders.js";
import { tenantId } from "./tenant.js";

/**
 * Rechtstexte des Shops (Sprint C6). Impressum und „Versand & Zahlung“ entstehen aus Firmenprofil,
 * Versandzonen und Zahlarten; hier liegen die frei geschriebenen Texte und Ergänzungen.
 * imprint = Ergänzungen zum Impressum (Register, Vertretung …)
 */
export const legalPageKindEnum = pgEnum("legal_page_kind", [
  "imprint",
  "terms",
  "withdrawal",
  "privacy",
]);

export const legalPages = pgTable(
  "legal_pages",
  {
    tenantId: tenantId(),
    kind: legalPageKindEnum().notNull(),
    content: text().notNull().default(""),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.kind] })],
);

/**
 * Widerrufe über die Widerrufsfunktion (§ 356a BGB, seit 19.06.2026). Gespeichert wird genau,
 * was der Kunde übermittelt hat, mit Eingangszeitpunkt; die Bestellung wird zugeordnet, wenn
 * Nummer und E-Mail passen. Ob der Widerruf wirksam ist, prüft der Händler.
 */
export const withdrawals = pgTable(
  "withdrawals",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid(),
    name: text().notNull(),
    /** Wie eingegeben: Bestellnummer oder andere Angabe zum Vertrag */
    contract: text().notNull(),
    email: text().notNull(),
    /** Optional: welche Artikel, Grund */
    details: text().notNull().default(""),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.tenantId, t.receivedAt),
    foreignKey({
      name: "withdrawals_order_same_tenant",
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
    }),
  ],
);

/**
 * Zustimmung zu AGB und AVV von wawisys (Len, 27.10.2026): wer, welcher Stand, wann. Je Person,
 * nicht je Firma – bei der Registrierung gibt es noch keine. Ohne tenant_id und ohne RLS: nur der
 * Server liest und schreibt, immer mit der eigenen user_id (queries/legal-acceptance.ts).
 */
export const legalAcceptances = pgTable(
  "legal_acceptances",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** „terms“ (AGB) oder „dpa“ (AVV), siehe @wawisys/legal LEGAL_VERSIONS */
    document: text().notNull(),
    version: text().notNull(),
    acceptedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.document, t.version)],
);
