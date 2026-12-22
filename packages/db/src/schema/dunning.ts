import { boolean, integer, pgTable, uuid } from "drizzle-orm/pg-core";
import { updatedAt } from "./columns.js";
import { tenants } from "./tenant.js";

/**
 * Zahlungserinnerungen für offene Vorkasse-Bestellungen (Phase O, Sprint O1). Ohne Zeile: aus.
 * Tage zählen ab der Bestellung; der Worker hält zwischen zwei Stufen aber mindestens den
 * Abstand der Einstellung ein – auch wenn die Erinnerungen erst später eingeschaltet werden.
 */
export const paymentReminderSettings = pgTable("payment_reminder_settings", {
  tenantId: uuid()
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  enabled: boolean().notNull().default(false),
  /** Erste Erinnerung so viele Tage nach der Bestellung */
  firstDays: integer().notNull().default(7),
  /** Letzte Erinnerung; null = nur eine */
  secondDays: integer().default(14),
  /** Automatisch stornieren; null = nie */
  cancelDays: integer().default(21),
  updatedAt: updatedAt(),
});
