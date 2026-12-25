import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns.js";
import { products } from "./catalog.js";
import { discountCodes } from "./discounts.js";
import { orders } from "./orders.js";
import { tenantId, tenants } from "./tenant.js";

/**
 * Bewertungen (Phase R, docs/BEWERTUNGEN.md). R1: Produktbewertungen aus dem Shop; R4:
 * Shopbewertungen – dieselbe Tabelle ohne Artikel (`product_id` null).
 *
 * unconfirmed = E-Mail noch nicht bestätigt (nirgends sichtbar) · pending = wartet auf Prüfung ·
 * published = im Shop · hidden = vom Händler verborgen (mit Grund)
 */
export const reviewStatusEnum = pgEnum("review_status", [
  "unconfirmed",
  "pending",
  "published",
  "hidden",
]);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    /** null = Shopbewertung (R4): Service und Versand, kein Artikel */
    productId: uuid(),
    /** Variante zum Zeitpunkt der Bewertung als Text („110 / Rosé“); leer = ohne Angabe */
    variantLabel: text().notNull().default(""),
    email: text().notNull(),
    /** Wie eingegeben; angezeigt wird die Kurzform „Erika M.“ */
    name: text().notNull(),
    rating: smallint().notNull(),
    title: text().notNull().default(""),
    body: text().notNull(),
    status: reviewStatusEnum().notNull().default("unconfirmed"),
    /** Bezahlte Bestellung mit diesem Artikel unter der bestätigten Adresse */
    verified: boolean().notNull().default(false),
    /** Warum eine Bewertung in die Prüfung ging (z. B. „Schimpfwort“) bzw. verborgen ist */
    flag: text(),
    /** shop = Formular im Shop; später request (Anfrage-Mail) und import */
    source: text().notNull().default("shop"),
    /** sha256 des Bestätigungslinks; nach der Bestätigung null */
    confirmTokenHash: text(),
    confirmedAt: timestamp({ withTimezone: true }),
    publishedAt: timestamp({ withTimezone: true }),
    /** Mit Dankeschön-Rabattcode bewertet (R2) – im Shop gekennzeichnet */
    incentivized: boolean().notNull().default(false),
    helpfulUp: integer().notNull().default(0),
    helpfulDown: integer().notNull().default(0),
    /** Öffentliche Antwort des Händlers (R3) */
    reply: text(),
    repliedAt: timestamp({ withTimezone: true }),
    /** Schlagworte, nur im Admin sichtbar */
    tags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Händler hat den Hinweis auf diese Bewertung bekommen (sofort bzw. in der Tagesübersicht) */
    notifiedAt: timestamp({ withTimezone: true }),
    /** Umzug (R3): woher die Bewertung stammt („Judge.me“) – im Shop sichtbar */
    importedFrom: text(),
    /** Kennung beim alten System bzw. Prüfsumme des Inhalts – verhindert doppelten Import */
    importRef: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("reviews_id_tenant").on(t.id, t.tenantId),
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "reviews_product_same_tenant",
    }).onDelete("cascade"),
    index().on(t.productId, t.status, t.publishedAt),
    index().on(t.tenantId, t.status, t.createdAt),
    uniqueIndex().on(t.confirmTokenHash),
    uniqueIndex("reviews_import_ref").on(t.tenantId, t.importRef),
    // Je Adresse und Artikel höchstens eine bestätigte Bewertung – eine neue ersetzt die alte
    uniqueIndex("reviews_one_per_email")
      .on(t.tenantId, t.productId, t.email)
      .where(sql`${t.status} <> 'unconfirmed'`),
    // Shopbewertung: eine je Adresse (R4)
    uniqueIndex("reviews_one_shop_per_email")
      .on(t.tenantId, t.email)
      .where(sql`${t.productId} is null and ${t.status} <> 'unconfirmed'`),
    check("reviews_rating", sql`${t.rating} between 1 and 5`),
  ],
);

/** Fotos einer Bewertung (über packages/media gespeichert, wie Artikelbilder) */
export const reviewMedia = pgTable(
  "review_media",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    reviewId: uuid().notNull(),
    basePath: text().notNull(),
    widths: integer().array().notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.reviewId, t.tenantId],
      foreignColumns: [reviews.id, reviews.tenantId],
      name: "review_media_review_same_tenant",
    }).onDelete("cascade"),
    index().on(t.reviewId, t.position),
  ],
);

/** „Hilfreich?“ – eine Stimme je Besucher (zufällige Kennung im Cookie, hier nur als Hash) */
export const reviewVotes = pgTable(
  "review_votes",
  {
    tenantId: tenantId(),
    reviewId: uuid().notNull(),
    voter: text().notNull(),
    value: smallint().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.reviewId, t.voter] }),
    foreignKey({
      columns: [t.reviewId, t.tenantId],
      foreignColumns: [reviews.id, reviews.tenantId],
      name: "review_votes_review_same_tenant",
    }).onDelete("cascade"),
    check("review_votes_value", sql`${t.value} in (-1, 1)`),
  ],
);

/** Einstellungen je Firma. Ohne Zeile: Bewertungen aus */
export const reviewSettings = pgTable(
  "review_settings",
  {
    tenantId: uuid()
      .primaryKey()
      .references(() => tenants.id, { onDelete: "cascade" }),
    enabled: boolean().notNull().default(false),
    /** buyers = nur mit Kauf unter der Adresse, everyone = jede bestätigte Adresse */
    whoCanReview: text({ enum: ["buyers", "everyone"] })
      .notNull()
      .default("buyers"),
    /** instant = gleich sichtbar, review = erst nach Prüfung – für alle Sterne gleich (UWG) */
    publish: text({ enum: ["instant", "review"] })
      .notNull()
      .default("instant"),
    /** Bewertungsanfragen per Mail (R2) – nur an Bestellungen mit Häkchen in der Kasse */
    requestsEnabled: boolean().notNull().default(false),
    /** Tage nach Versand (digitale Artikel: nach Zahlung) */
    requestDelayDays: integer().notNull().default(7),
    /** Erinnerung so viele Tage nach der Anfrage; null = keine */
    reminderDays: integer().default(7),
    /** Dankeschön: Rabattcode (P2), gezeigt nach jeder Bewertung bzw. nur mit Foto */
    thanksCodeId: uuid().references(() => discountCodes.id, { onDelete: "set null" }),
    thanksScope: text({ enum: ["all", "photo"] })
      .notNull()
      .default("photo"),
    /** Hinweis an den Händler: 1–3 Sterne sofort, sonst einmal täglich gesammelt (R3) */
    notifyMerchant: boolean().notNull().default(true),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("review_settings_who", sql`${t.whoCanReview} in ('buyers', 'everyone')`),
    check("review_settings_publish", sql`${t.publish} in ('instant', 'review')`),
    check(
      "review_settings_requests",
      sql`${t.requestDelayDays} between 1 and 60 and (${t.reminderDays} is null or ${t.reminderDays} between 1 and 60) and ${t.thanksScope} in ('all', 'photo')`,
    ),
  ],
);

/**
 * Bewertungsanfrage je Bestellung (R2). Der Link enthält einen Zufallswert, gespeichert sind nur
 * die Hashes (Anfrage und Erinnerung haben je einen eigenen Link, beide gelten).
 * scheduled → sent → reminded; done = alles bewertet; skipped = nicht (mehr) zu senden
 */
export const reviewRequests = pgTable(
  "review_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid().notNull(),
    email: text().notNull(),
    status: text({ enum: ["scheduled", "sent", "reminded", "done", "skipped"] })
      .notNull()
      .default("scheduled"),
    tokenHashes: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    dueAt: timestamp({ withTimezone: true }).notNull(),
    sentAt: timestamp({ withTimezone: true }),
    remindedAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    skipReason: text(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.orderId),
    index().on(t.tenantId, t.sentAt),
    foreignKey({
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
      name: "review_requests_order_same_tenant",
    }).onDelete("cascade"),
    check(
      "review_requests_status",
      sql`${t.status} in ('scheduled', 'sent', 'reminded', 'done', 'skipped')`,
    ),
  ],
);

/** Abmeldung von Bewertungsanfragen je Adresse (nur der Hash der E-Mail) */
export const reviewOptouts = pgTable(
  "review_optouts",
  {
    tenantId: tenantId(),
    emailHash: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.emailHash] })],
);

/**
 * Eigene Fragen im Bewertungsformular (R3), z. B. „Passform“ mit Auswahl. Ohne Kategorien gilt eine
 * Frage für alle Artikel, sonst nur für Artikel dieser Kategorien.
 */
export const reviewQuestions = pgTable(
  "review_questions",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    kind: text({ enum: ["choice", "scale", "text"] }).notNull(),
    label: text().notNull(),
    /** Antworten bei „Auswahl“ in dieser Reihenfolge */
    options: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    required: boolean().notNull().default(false),
    categoryIds: uuid()
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    position: integer().notNull().default(0),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("review_questions_id_tenant").on(t.id, t.tenantId),
    index().on(t.tenantId, t.position),
    check("review_questions_kind", sql`${t.kind} in ('choice', 'scale', 'text')`),
  ],
);

/** Antwort je Bewertung und Frage – eigene Tabelle, damit der Shop danach filtern kann */
export const reviewAnswers = pgTable(
  "review_answers",
  {
    tenantId: tenantId(),
    reviewId: uuid().notNull(),
    questionId: uuid().notNull(),
    value: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.reviewId, t.questionId] }),
    foreignKey({
      columns: [t.reviewId, t.tenantId],
      foreignColumns: [reviews.id, reviews.tenantId],
      name: "review_answers_review_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.questionId, t.tenantId],
      foreignColumns: [reviewQuestions.id, reviewQuestions.tenantId],
      name: "review_answers_question_same_tenant",
    }).onDelete("cascade"),
    index().on(t.questionId, t.value),
  ],
);

/**
 * Meldung einer Bewertung aus dem Shop (R3, DSA Art. 16). Der Händler entscheidet: bleibt (mit
 * Begründung) oder verbergen (mit Grund); wer eine E-Mail angibt, bekommt die Entscheidung. Die
 * Adresse wird nach dieser Mail gelöscht.
 */
export const reviewReports = pgTable(
  "review_reports",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    reviewId: uuid().notNull(),
    reason: text().notNull(),
    details: text().notNull().default(""),
    name: text().notNull().default(""),
    email: text(),
    status: text({ enum: ["open", "kept", "hidden"] })
      .notNull()
      .default("open"),
    /** Begründung der Entscheidung */
    decision: text(),
    decidedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.reviewId, t.tenantId],
      foreignColumns: [reviews.id, reviews.tenantId],
      name: "review_reports_review_same_tenant",
    }).onDelete("cascade"),
    index().on(t.tenantId, t.status),
    index().on(t.reviewId),
    check("review_reports_status", sql`${t.status} in ('open', 'kept', 'hidden')`),
  ],
);

/**
 * Kundenfragen zum Artikel (R4). unconfirmed = E-Mail noch nicht bestätigt · open = wartet auf die
 * Antwort des Händlers · answered = mit Antwort im Shop · hidden = verborgen (mit Grund). Im Shop
 * erscheinen nur beantwortete Fragen.
 */
export const productQuestions = pgTable(
  "product_questions",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    productId: uuid().notNull(),
    email: text().notNull(),
    /** Wie eingegeben; angezeigt wird die Kurzform „Erika M.“ */
    name: text().notNull(),
    question: text().notNull(),
    status: text({ enum: ["unconfirmed", "open", "answered", "hidden"] })
      .notNull()
      .default("unconfirmed"),
    answer: text(),
    answeredAt: timestamp({ withTimezone: true }),
    /** Grund beim Verbergen bzw. Auffälligkeit (Schimpfwort, Link) */
    flag: text(),
    /** sha256 des Bestätigungslinks; nach der Bestätigung null */
    confirmTokenHash: text(),
    confirmedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "product_questions_product_same_tenant",
    }).onDelete("cascade"),
    index().on(t.productId, t.status, t.answeredAt),
    index().on(t.tenantId, t.status, t.createdAt),
    uniqueIndex().on(t.confirmTokenHash),
    check(
      "product_questions_status",
      sql`${t.status} in ('unconfirmed', 'open', 'answered', 'hidden')`,
    ),
  ],
);
