import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt } from "./columns.js";
import { variants } from "./catalog.js";
import { tenantId } from "./tenant.js";

/**
 * Mail „Wieder da“ (Sprint C15): Jemand möchte einmal Bescheid bekommen, sobald eine ausverkaufte
 * Variante wieder lieferbar ist. Zählt erst nach der Bestätigung per Mail-Link; nach dem Versand
 * wird die Zeile samt Adresse gelöscht.
 */
export const restockAlerts = pgTable(
  "restock_alerts",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    variantId: uuid().notNull(),
    /** Klein geschrieben */
    email: text().notNull(),
    /** Text, wie er am Formular stand (Nachweis der Einwilligung) */
    consentText: text().notNull(),
    /** sha256 des Links in der Bestätigungsmail; gilt danach zum Austragen weiter */
    tokenHash: text().notNull(),
    confirmSentAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp({ withTimezone: true }),
    /** Mail „Wieder da“ ist eingereiht – verhindert eine zweite */
    notifiedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "restock_alerts_variant_same_tenant",
    }).onDelete("cascade"),
    uniqueIndex().on(t.variantId, t.email),
    uniqueIndex().on(t.tokenHash),
    index().on(t.tenantId, t.email),
    index("restock_alerts_waiting")
      .on(t.tenantId)
      .where(sql`${t.confirmedAt} is not null and ${t.notifiedAt} is null`),
  ],
);
