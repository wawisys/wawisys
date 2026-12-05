import { sql } from "drizzle-orm";
import { boolean, check, pgEnum, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/** test = Testschlüssel (nur Testbestellungen), live = echtes Geld */
export const paymentModeEnum = pgEnum("payment_mode", ["test", "live"]);

/**
 * Zugänge zu Zahlungsanbietern je Tenant (ENTSCHEIDUNGEN.md, Punkt 17). Der Schlüssel liegt mit
 * PAYMENT_SECRET verschlüsselt (secret-box.ts); angezeigt werden nur die letzten Zeichen.
 */
export const paymentAccounts = pgTable(
  "payment_accounts",
  {
    tenantId: tenantId(),
    provider: text().notNull(),
    mode: paymentModeEnum().notNull(),
    /** api_key: Schlüssel des Händlers; oauth: Mollie Connect (secretEncrypted = Erneuerungs-Token) */
    auth: text().$type<"api_key" | "oauth">().notNull().default("api_key"),
    secretEncrypted: text().notNull(),
    keyHint: text().notNull(),
    /** Nur OAuth: Zugriffs-Token (verschlüsselt, gilt eine Stunde) und bis wann */
    accessTokenEncrypted: text(),
    accessExpiresAt: timestamp({ withTimezone: true }),
    /** Nur OAuth: Website-Profil bei Mollie (pfl_…), Pflicht beim Anlegen von Zahlungen */
    profileId: text(),
    /** Nur OAuth: Name der Organisation bei Mollie, zur Anzeige */
    accountName: text(),
    /** Nur OAuth: Mollie hat das Konto für echtes Geld freigeschaltet (onboarding canReceivePayments) */
    liveReady: boolean().notNull().default(false),
    /** Nur OAuth: von Mollie erteilte Berechtigungen (Leerzeichen-getrennt) – fehlt eine, neu verbinden */
    oauthScopes: text(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.provider] }),
    check("payment_accounts_auth", sql`${t.auth} in ('api_key', 'oauth')`),
  ],
);
