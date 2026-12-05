import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns.js";
import { orders } from "./orders.js";
import { tenantId } from "./tenant.js";

/**
 * Rabattcodes (Sprint P2): Preisnachlass auf eine Bestellung – kein Wertgutschein. Ein Code je
 * Bestellung, zusätzlich zu Abo- und Mitgliederrabatt. Der Code steht in Großbuchstaben, die
 * Eingabe im Shop ist unabhängig von der Schreibweise.
 *
 * percent: `value` 1–100 (%) · amount: `value` in Cent brutto · free_shipping: `value` 0
 */
export const discountKindEnum = pgEnum("discount_kind", ["percent", "amount", "free_shipping"]);

export const discountCodes = pgTable(
  "discount_codes",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    code: text().notNull(),
    kind: discountKindEnum().notNull(),
    value: integer().notNull(),
    /** Mindestwarenwert in Cent (vor dem Rabatt); null = keiner */
    minSubtotal: integer(),
    startsAt: timestamp({ withTimezone: true }),
    endsAt: timestamp({ withTimezone: true }),
    /** Einlösungen insgesamt bzw. je E-Mail-Adresse; null = unbegrenzt */
    usageLimit: integer(),
    perCustomerLimit: integer(),
    /** Nur für Kunden ohne frühere Bestellung (nach E-Mail, stornierte zählen nicht) */
    firstOrderOnly: boolean().notNull().default(false),
    /**
     * Abos (P2 Schritt 2): Gilt ein Prozent-Code auch für Folgelieferungen? first = nur die erste
     * Bestellung, limited = Lieferung 1 bis `subscriptionDeliveries`, forever = jede Lieferung
     */
    subscriptionScope: text({ enum: ["first", "limited", "forever"] })
      .notNull()
      .default("first"),
    subscriptionDeliveries: integer(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.tenantId, t.code),
    unique("discount_codes_id_tenant").on(t.id, t.tenantId),
    check("discount_codes_code", sql`${t.code} ~ '^[A-Z0-9_-]{3,32}$'`),
    check(
      "discount_codes_value",
      sql`(${t.kind} = 'percent' and ${t.value} between 1 and 100)
        or (${t.kind} = 'amount' and ${t.value} > 0)
        or (${t.kind} = 'free_shipping' and ${t.value} = 0)`,
    ),
    check(
      "discount_codes_subscription",
      sql`(${t.subscriptionScope} = 'first' and ${t.subscriptionDeliveries} is null)
        or (${t.kind} = 'percent' and ${t.subscriptionScope} = 'forever' and ${t.subscriptionDeliveries} is null)
        or (${t.kind} = 'percent' and ${t.subscriptionScope} = 'limited' and ${t.subscriptionDeliveries} between 2 and 99)`,
    ),
    check(
      "discount_codes_limits",
      sql`(${t.minSubtotal} is null or ${t.minSubtotal} >= 0)
        and (${t.usageLimit} is null or ${t.usageLimit} > 0)
        and (${t.perCustomerLimit} is null or ${t.perCustomerLimit} > 0)
        and (${t.startsAt} is null or ${t.endsAt} is null or ${t.startsAt} < ${t.endsAt})`,
    ),
  ],
);

/**
 * Einlösungen: je Bestellung höchstens eine. Storno oder abgebrochene Zahlung löscht sie wieder –
 * gezählt wird, was gilt. `amount` = gesparter Betrag in Cent (beim Gratisversand der Versand).
 */
export const discountRedemptions = pgTable(
  "discount_redemptions",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    discountCodeId: uuid().notNull(),
    orderId: uuid().notNull(),
    email: text().notNull(),
    amount: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.orderId),
    index().on(t.discountCodeId, t.email),
    foreignKey({
      columns: [t.discountCodeId, t.tenantId],
      foreignColumns: [discountCodes.id, discountCodes.tenantId],
      name: "discount_redemptions_code_same_tenant",
    }), // NO ACTION: Code mit Einlösungen lässt sich nicht löschen (Firma löschen geht)
    foreignKey({
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
      name: "discount_redemptions_order_same_tenant",
    }).onDelete("cascade"),
    check("discount_redemptions_amount", sql`${t.amount} >= 0`),
  ],
);
