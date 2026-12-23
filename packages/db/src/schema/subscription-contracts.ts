import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { BoxItem } from "../box-rules.js";
import {
  DEFAULT_CANCEL_REASONS,
  type CancelReason,
  type CustomerAction,
  type Discount,
  type DiscountStep,
  type FixedSchedule,
  type GiftInfo,
  type MultiDiscount,
  type PlanGift,
  type PlanMembership,
  type PlanPrepaid,
  type PlanTerms,
  type PlanTrial,
  type CouponDiscount,
  type RetentionDiscount,
} from "../subscription-rules.js";
import { categories, products, variants } from "./catalog.js";
import { createdAt, updatedAt } from "./columns.js";
import { customers, type Address } from "./customers.js";
import { orders } from "./orders.js";
import { shops, tenantId, tenants } from "./tenant.js";

/*
 * Abos für Händler (Phase S, docs/ABOS.md). Nicht verwechseln: `subscriptions` ist der Tarif,
 * den der Händler wawisys zahlt (Phase T). Hier geht es um Abos seiner Kunden.
 */

export const intervalUnitEnum = pgEnum("interval_unit", ["day", "week", "month", "year"]);
export const planShippingEnum = pgEnum("plan_shipping", ["normal", "first_only", "free"]);
/** charge = Abbuchung per Mollie-Mandat, invoice = Rechnung bzw. Zahlungslink je Lieferung */
export const subscriptionPaymentModeEnum = pgEnum("subscription_payment_mode", [
  "charge",
  "invoice",
]);
/**
 * active, paused (bis `paused_until` oder auf Widerruf), cancelled (gekündigt, läuft bis
 * `ends_after_delivery`), ended (vorbei), failed (Zahlung endgültig fehlgeschlagen)
 */
export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "active",
  "paused",
  "cancelled",
  "ended",
  "failed",
]);
export const subscriptionCycleStatusEnum = pgEnum("subscription_cycle_status", [
  "scheduled",
  "skipped",
  "paid",
  "failed",
]);

/** Einstellungen → Abos, eine Zeile je Firma. Ohne Zeile sind Abos aus. */
export const subscriptionSettings = pgTable(
  "subscription_settings",
  {
    tenantId: uuid()
      .primaryKey()
      .references(() => tenants.id, { onDelete: "cascade" }),
    enabled: boolean().notNull().default(false),
    /** Rechnungsmodus zusätzlich zur Abbuchung anbieten (ohne Mollie der einzige Weg) */
    invoiceMode: boolean().notNull().default(false),
    /** Erlaubte Kundenaktionen im Portal (S4); Kündigen ist immer erlaubt (§ 312k BGB) */
    customerActions: jsonb()
      .$type<CustomerAction[]>()
      .notNull()
      .default([
        "pause",
        "skip",
        "reschedule",
        "changeInterval",
        "changeQuantity",
        "changeAddress",
      ]),
    /** Erinnerung (zugleich SEPA-Vorabankündigung) so viele Tage vor der Verlängerung (S3) */
    reminderDays: integer().notNull().default(3),
    /** Fehlt Bestand zur Verlängerung: Lieferung überspringen oder täglich erneut versuchen (S3) */
    outOfStock: text().notNull().default("skip"),
    /** Abgelehnte Abbuchung: erneut versuchen so viele Tage nach dem Termin (S3, aufsteigend) */
    retryDays: jsonb().$type<number[]>().notNull().default([1, 3, 7]),
    /** Nach dem letzten Fehlversuch: Abo pausieren oder beenden (Status „failed“) */
    afterFailure: text().notNull().default("pause"),
    /** Rechnungsmodus: Zahlungserinnerung so viele Tage nach der Rechnung, 0 = keine */
    invoiceReminderDays: integer().notNull().default(7),
    /** Kundenportal (S4): höchstens so lange pausieren bzw. den Termin so weit verschieben */
    maxPauseDays: integer().notNull().default(90),
    maxRescheduleDays: integer().notNull().default(28),
    /** Kündigungsgründe mit Rückhalteangebot im Kundenportal (S6); „Anderer Grund“ kommt dazu */
    cancelReasons: jsonb().$type<CancelReason[]>().notNull().default(DEFAULT_CANCEL_REASONS),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "subscription_settings_values",
      sql`${t.reminderDays} between 0 and 14 and ${t.outOfStock} in ('skip', 'wait')
        and ${t.afterFailure} in ('pause', 'cancel') and ${t.invoiceReminderDays} between 0 and 30
        and jsonb_array_length(${t.retryDays}) <= 5
        and ${t.maxPauseDays} between 1 and 365 and ${t.maxRescheduleDays} between 1 and 90`,
    ),
  ],
);

/** Abo-Plan: Angebot im Shop (Intervall, Rabatt, Laufzeit). */
export const sellingPlans = pgTable(
  "selling_plans",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    name: text().notNull(),
    intervalUnit: intervalUnitEnum().notNull(),
    intervalCount: integer().notNull(),
    discount: jsonb().$type<Discount>().notNull().default({ type: "none" }),
    discountSteps: jsonb().$type<DiscountStep[]>().notNull().default([]),
    minDeliveries: integer(),
    maxDeliveries: integer(),
    setupFee: integer().notNull().default(0),
    minOrderValue: integer(),
    shipping: planShippingEnum().notNull().default("normal"),
    /** Höherer Rabatt ab mehreren Artikeln im Abo (S6) */
    multiDiscount: jsonb().$type<MultiDiscount>(),
    /** Gratis-Geschenk zur n-ten Lieferung (S6) */
    gift: jsonb().$type<PlanGift>(),
    /** Probezeit (S7) */
    trial: jsonb().$type<PlanTrial>(),
    /** Feste Termine im Monat mit Bestellschluss (S7) */
    fixed: jsonb().$type<FixedSchedule>(),
    /** Prepaid: Lieferungen je Zahlung und was danach passiert (S7) */
    prepaid: jsonb().$type<PlanPrepaid>(),
    /** Mitgliedschaft (S8): Rabatt im ganzen Shop, solange das Abo läuft */
    membership: jsonb().$type<PlanMembership>(),
    active: boolean().notNull().default(true),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("selling_plans_id_tenant").on(t.id, t.tenantId),
    index().on(t.tenantId),
    check(
      "selling_plans_values",
      sql`${t.intervalCount} between 1 and 365
        and (${t.minDeliveries} is null or ${t.minDeliveries} >= 1)
        and (${t.maxDeliveries} is null or ${t.maxDeliveries} >= 1)
        and ${t.setupFee} >= 0
        and (${t.minOrderValue} is null or ${t.minOrderValue} >= 0)`,
    ),
  ],
);

/** Welche Artikel, Varianten oder Kategorien ein Plan abdeckt – genau eins je Zeile. */
export const sellingPlanAssignments = pgTable(
  "selling_plan_assignments",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    sellingPlanId: uuid().notNull(),
    productId: uuid(),
    variantId: uuid(),
    categoryId: uuid(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.sellingPlanId, t.tenantId],
      foreignColumns: [sellingPlans.id, sellingPlans.tenantId],
      name: "selling_plan_assignments_plan_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "selling_plan_assignments_product_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "selling_plan_assignments_variant_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.categoryId, t.tenantId],
      foreignColumns: [categories.id, categories.tenantId],
      name: "selling_plan_assignments_category_same_tenant",
    }).onDelete("cascade"),
    uniqueIndex().on(t.sellingPlanId, t.productId),
    uniqueIndex().on(t.sellingPlanId, t.variantId),
    uniqueIndex().on(t.sellingPlanId, t.categoryId),
    index().on(t.tenantId),
    check(
      "selling_plan_assignments_one_target",
      sql`num_nonnulls(${t.productId}, ${t.variantId}, ${t.categoryId}) = 1`,
    ),
  ],
);

/** Kundenabo: Vertrag zwischen Endkunde und Händler. */
export const subscriptionContracts = pgTable(
  "subscription_contracts",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: "cascade" }),
    /** Fortlaufend je Tenant ab 1 (Anzeige „Abo 12“) */
    number: integer().notNull(),
    customerId: uuid().references(() => customers.id, { onDelete: "set null" }),
    email: text().notNull(),
    status: subscriptionStatusEnum().notNull().default("active"),
    /**
     * Plan, aus dem das Abo entstand; null, wenn der Plan gelöscht wurde. Fremdschlüssel
     * (selling_plan_id, tenant_id) in Migration 0047 – ON DELETE SET NULL (selling_plan_id)
     */
    sellingPlanId: uuid(),
    /** Bedingungen zum Abschluss – spätere Planänderungen gelten nicht rückwirkend */
    terms: jsonb().$type<PlanTerms>().notNull(),
    paymentMode: subscriptionPaymentModeEnum().notNull(),
    /** Mollie-Kunde (cst_…) und Mandat (mdt_…) für Abbuchungen */
    mollieCustomerId: text(),
    mollieMandateId: text(),
    shippingAddress: jsonb().$type<Address>().notNull(),
    billingAddress: jsonb().$type<Address>().notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    /** Nächste Lieferung bzw. Abbuchung; null bei beendeten Abos */
    nextAt: timestamp({ withTimezone: true }),
    /** Bisher bezahlte Lieferungen */
    deliveries: integer().notNull().default(0),
    pausedUntil: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    /** Gekündigt: endet nach dieser Lieferung (Mindestlaufzeit berücksichtigt) */
    endsAfterDelivery: integer(),
    cancelReason: text(),
    /** Geheimnis für Links in Mails (S4), gehasht */
    portalTokenHash: text(),
    /**
     * Takt nach Pause oder verschobenem Termin (S4): Lieferung `anchorCycle` liegt auf
     * `scheduleAnchor`, die folgenden im Intervall danach. Ohne Anker zählt der Abschluss.
     */
    scheduleAnchor: timestamp({ withTimezone: true }),
    anchorCycle: integer(),
    /** Kundenportal: Mollie-Zahlung (Kleinstbetrag), die ein neues Mandat liefern soll (S4) */
    mandatePaymentRef: text(),
    /** Angenommenes Rückhalteangebot „Rabatt“ (S6), zusätzlich zum Abo-Rabatt */
    retentionDiscount: jsonb().$type<RetentionDiscount>(),
    /** Rabattcode der ersten Bestellung, der auch für Folgelieferungen gilt (P2 Schritt 2) */
    couponDiscount: jsonb().$type<CouponDiscount>(),
    /** Prepaid (S7): Lieferungen bis einschließlich dieser sind bezahlt; null ohne Prepaid */
    prepaidThrough: integer(),
    /** Kunde hat im Portal einen weiteren Block gekauft – die nächste Abbuchung gilt für ihn */
    prepaidRenew: boolean().notNull().default(false),
    /** Geschenk-Abo (S7): Gruß und Mail des Beschenkten; Lieferadresse ist die des Beschenkten */
    giftInfo: jsonb().$type<GiftInfo>(),
    /**
     * Mitgliedschaft (S8): Ende der bezahlten Zeit, wenn das Abo vorbei ist – bis dahin bleibt der
     * Zugang. Bei laufenden Abos null.
     */
    accessUntil: timestamp({ withTimezone: true }),
    /** Umzug (S9): Herkunft „seal:123“ – derselbe Import legt das Abo nicht zweimal an */
    importRef: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("subscription_contracts_id_tenant").on(t.id, t.tenantId),
    uniqueIndex().on(t.tenantId, t.number),
    uniqueIndex().on(t.tenantId, t.importRef),
    index().on(t.tenantId, t.status),
    index().on(t.nextAt),
    index().on(t.mollieMandateId),
    check(
      "subscription_contracts_values",
      sql`${t.number} >= 1 and ${t.deliveries} >= 0
        and (${t.endsAfterDelivery} is null or ${t.endsAfterDelivery} >= 0)`,
    ),
  ],
);

/** Positionen eines Abos. Titel und SKU als Momentaufnahme wie bei Bestellungen. */
export const subscriptionLines = pgTable(
  "subscription_lines",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    contractId: uuid().notNull(),
    /** null, wenn die Variante gelöscht wurde */
    variantId: uuid(),
    sku: text().notNull(),
    title: text().notNull(),
    label: text().notNull().default(""),
    quantity: integer().notNull(),
    /** Stückpreis vor Abo-Rabatt in Cent; null = aktueller Artikelpreis (Preis-Sync) */
    basePrice: integer(),
    /**
     * Angekündigte Preiserhöhung (S5): gilt ab der ersten Lieferung an oder nach `pendingFrom`
     * (mindestens 4 Wochen nach der Mail an den Kunden), dann wird sie zum Grundpreis
     */
    pendingPrice: integer(),
    pendingFrom: timestamp({ withTimezone: true }),
    position: integer().notNull().default(0),
    /** Box zum Selbstzusammenstellen (S7): Auswahl des Kunden, im Portal änderbar */
    selection: jsonb().$type<BoxItem[]>(),
  },
  (t) => [
    foreignKey({
      columns: [t.contractId, t.tenantId],
      foreignColumns: [subscriptionContracts.id, subscriptionContracts.tenantId],
      name: "subscription_lines_contract_same_tenant",
    }).onDelete("cascade"),
    index().on(t.contractId),
    check(
      "subscription_lines_values",
      sql`${t.quantity} between 1 and 999 and (${t.basePrice} is null or ${t.basePrice} >= 0)`,
    ),
  ],
);

/** Eine Lieferung bzw. Abbuchung. (contract_id, cycle) eindeutig – nie doppelt buchen. */
export const subscriptionCycles = pgTable(
  "subscription_cycles",
  {
    tenantId: tenantId(),
    contractId: uuid().notNull(),
    /** 1 = erste Lieferung (Abschluss im Checkout) */
    cycle: integer().notNull(),
    status: subscriptionCycleStatusEnum().notNull().default("scheduled"),
    dueAt: timestamp({ withTimezone: true }).notNull(),
    orderId: uuid(),
    /** Fehlgeschlagene Versuche (S3) */
    attempts: integer().notNull().default(0),
    lastError: text(),
    /** Erinnerung vor der Abbuchung verschickt (S3) */
    remindedAt: timestamp({ withTimezone: true }),
    /** Abgelehnte Abbuchung: nächster Versuch (der Planer reiht ihn ein) */
    retryAt: timestamp({ withTimezone: true }),
    /** Rechnungsmodus: Zahlungserinnerung verschickt */
    paymentRemindedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.contractId, t.cycle] }),
    foreignKey({
      columns: [t.contractId, t.tenantId],
      foreignColumns: [subscriptionContracts.id, subscriptionContracts.tenantId],
      name: "subscription_cycles_contract_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
      name: "subscription_cycles_order_same_tenant",
    }),
    index().on(t.status, t.dueAt),
    // Je Abo höchstens eine geplante Lieferung – auch wenn zwei Planer gleichzeitig laufen
    uniqueIndex("subscription_cycles_one_scheduled")
      .on(t.contractId)
      .where(sql`${t.status} = 'scheduled'`),
    check("subscription_cycles_values", sql`${t.cycle} >= 1 and ${t.attempts} >= 0`),
  ],
);

/** Verlauf eines Abos: wer hat wann was geändert (Händler, Kunde, System). */
export const subscriptionEvents = pgTable(
  "subscription_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    contractId: uuid().notNull(),
    /** z. B. created, paused, resumed, skipped, cancelled, changed, payment_failed */
    type: text().notNull(),
    /** merchant, customer, system */
    actor: text().notNull(),
    /** Benutzer im Admin, sonst null */
    userId: text(),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.contractId, t.tenantId],
      foreignColumns: [subscriptionContracts.id, subscriptionContracts.tenantId],
      name: "subscription_events_contract_same_tenant",
    }).onDelete("cascade"),
    index().on(t.contractId, t.createdAt),
    check("subscription_events_actor", sql`${t.actor} in ('merchant', 'customer', 'system')`),
  ],
);

/**
 * Kündigung über den Kündigungsbutton (§ 312k BGB): ohne Login, wie eingegeben gespeichert. Passt
 * sie zu einem Abo (Nummer und E-Mail) und ist sie ordentlich zum nächstmöglichen Termin, wird
 * sie sofort wirksam (`contract_id`); sonst prüft der Händler.
 */
export const subscriptionCancellations = pgTable(
  "subscription_cancellations",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    /** Zugeordnetes Abo; null, wenn nichts passt oder das Abo gelöscht wurde */
    contractId: uuid(),
    name: text().notNull(),
    email: text().notNull(),
    /** Wie eingegeben: Abo-Nummer oder andere Angabe zum Vertrag */
    contract: text().notNull(),
    /** ordinary = ordentlich, extraordinary = außerordentlich (mit Grund) */
    kind: text().notNull(),
    reason: text().notNull().default(""),
    /** null = zum nächstmöglichen Termin */
    effectiveDate: text(),
    /** Sofort angewendet (true) oder vom Händler zu prüfen */
    applied: boolean().notNull().default(false),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Händler hat eine nicht sofort wirksame Kündigung geprüft (S5): accepted oder rejected */
    decision: text(),
    decidedAt: timestamp({ withTimezone: true }),
    decisionNote: text(),
  },
  (t) => [
    // Fremdschlüssel (contract_id, tenant_id) in Migration 0056 – ON DELETE SET NULL (contract_id)
    index().on(t.tenantId, t.receivedAt),
    check("subscription_cancellations_kind", sql`${t.kind} in ('ordinary', 'extraordinary')`),
    check(
      "subscription_cancellations_decision",
      sql`${t.decision} is null or ${t.decision} in ('accepted', 'rejected')`,
    ),
  ],
);

/**
 * Kundenportal (S4): Anmeldelink per Mail – nur der Hash liegt hier, 30 Minuten gültig, einmal
 * benutzbar. Gilt für alle Abos der Adresse bei dieser Firma.
 */
export const subscriptionPortalTokens = pgTable(
  "subscription_portal_tokens",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    email: text().notNull(),
    tokenHash: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    usedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.tokenHash), index().on(t.tenantId, t.email)],
);

/** Sitzung im Kundenportal (Cookie mit kurzer Laufzeit), ebenfalls nur gehasht. */
export const subscriptionPortalSessions = pgTable(
  "subscription_portal_sessions",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    email: text().notNull(),
    tokenHash: text().notNull(),
    /** Wie angemeldet (C11): `link` (Mail) oder `password`. Nach einem Link darf man kurz ohne altes Passwort ein neues setzen. */
    method: text().notNull().default("link"),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.tokenHash),
    index().on(t.tenantId, t.expiresAt),
    index().on(t.tenantId, t.email),
    check("subscription_portal_sessions_method", sql`${t.method} in ('link', 'password')`),
  ],
);

/**
 * Einmal-Artikel zur nächsten Lieferung (Kundenportal, S4): wird mit der nächsten Verlängerung
 * bestellt und berechnet, ohne Abo-Rabatt; danach steht hier die Bestellung.
 */
export const subscriptionOneTimeItems = pgTable(
  "subscription_one_time_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    contractId: uuid().notNull(),
    variantId: uuid().notNull(),
    quantity: integer().notNull(),
    /** Bestellung, mit der er geliefert wurde; null = wartet auf die nächste */
    orderId: uuid(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.contractId, t.tenantId],
      foreignColumns: [subscriptionContracts.id, subscriptionContracts.tenantId],
      name: "subscription_one_time_items_contract_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "subscription_one_time_items_variant_same_tenant",
    }).onDelete("cascade"),
    index().on(t.contractId),
    check("subscription_one_time_items_quantity", sql`${t.quantity} between 1 and 99`),
  ],
);
