import { sql } from "drizzle-orm";
import { check, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { createdAt, updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/** Ergebnis der Prüfung je Punkt: ok und ein kurzer deutscher Satz */
export interface MailServerCheck {
  ok: boolean;
  message: string;
}
export type MailServerChecks = Partial<
  Record<"smtp" | "testMail" | "spf" | "dkim" | "dmarc", MailServerCheck>
>;

/**
 * Eigener Mailserver des Händlers (KI Automat Sprint 5, Len 28.12.: „über den SMTP der eigenen
 * Domain“): Newsletter und Angebotsmails gehen darüber, Bestell- und Kontomails weiter über
 * wawisys. Eine Zeile je Firma. Passwort verschlüsselt (secret-box). Geprüft = SMTP-Anmeldung,
 * Testmail, SPF, DKIM (Selektor vom Händler) und DMARC; jede Änderung setzt die Prüfung zurück.
 */
export const mailServers = pgTable(
  "mail_servers",
  {
    tenantId: tenantId().primaryKey(),
    host: text().notNull(),
    port: integer().notNull(),
    username: text().notNull(),
    passwordEncrypted: text().notNull(),
    fromName: text().notNull(),
    /** Absender, z. B. angebote@haendler.de – die Domain wird geprüft */
    fromAddress: text().notNull(),
    dkimSelector: text().notNull(),
    /** Höchstens so viele Werbemails je Stunde (Postfach-Limits der Anbieter) */
    perHour: integer().notNull().default(100),
    checks: jsonb().$type<MailServerChecks>().notNull().default({}),
    checkedAt: timestamp({ withTimezone: true }),
    /** Alles bestanden; null = nicht (mehr) geprüft → keine Angebotsmail */
    verifiedAt: timestamp({ withTimezone: true }),
    updatedBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("mail_servers_port", sql`${t.port} between 1 and 65535`),
    check("mail_servers_per_hour", sql`${t.perHour} between 1 and 10000`),
  ],
);
