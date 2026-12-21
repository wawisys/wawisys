import { sql } from "drizzle-orm";
import { check, integer, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import { updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/**
 * Buchhaltung (Sprint H2): Angaben für den DATEV-Export, eine Zeile je Firma. Regeln und Vorschläge
 * in `datev.ts`; RLS in Migration 0099.
 */
export const accountingSettings = pgTable(
  "accounting_settings",
  {
    tenantId: tenantId().primaryKey(),
    /** DATEV-Beraternummer des Steuerberaters (1001–9999999) */
    consultantNumber: integer().notNull(),
    /** DATEV-Mandantennummer (1–99999) */
    clientNumber: integer().notNull(),
    chart: text().$type<"SKR03" | "SKR04">().notNull().default("SKR03"),
    /** Länge der Sachkonten (4–8); Debitoren haben eine Stelle mehr */
    accountLength: integer().notNull().default(4),
    /** Monat, in dem das Wirtschaftsjahr beginnt (1 = Januar) */
    fiscalYearStart: integer().notNull().default(1),
    /** Sammeldebitor für alle oder je Kunde die Kundennummer als Debitor */
    debtorMode: text().$type<"collective" | "customer">().notNull().default("collective"),
    collectiveDebtor: integer().notNull().default(10000),
    /** Erlöskonto je Steuersatz, z. B. { "19": 8400, "7": 8300, "0": 8195 } */
    revenueAccounts: jsonb().$type<Record<string, number>>().notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("accounting_settings_chart", sql`${t.chart} in ('SKR03', 'SKR04')`),
    check("accounting_settings_debtor_mode", sql`${t.debtorMode} in ('collective', 'customer')`),
    check(
      "accounting_settings_numbers",
      sql`${t.consultantNumber} between 1001 and 9999999 and ${t.clientNumber} between 1 and 99999 and ${t.accountLength} between 4 and 8 and ${t.fiscalYearStart} between 1 and 12`,
    ),
  ],
);
