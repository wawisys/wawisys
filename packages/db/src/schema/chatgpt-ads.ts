import {
  boolean,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt } from "./columns.js";
import { orders } from "./orders.js";
import { tenantId } from "./tenant.js";

/*
 * App „ChatGPT Ads“ (Len 31.10.2026, Nachbau der WordPress-Plugins „ChatGPT Product Feed“ und
 * „OpenAI Ads – Conversions“). Einstellungen als echte Spalten, damit die Bestell-Hooks in
 * packages/db ohne Zod auskommen; geprüft wird im Admin. Beide Tabellen mit RLS.
 */
export const chatgptAdsSettings = pgTable("chatgpt_ads_settings", {
  tenantId: tenantId().primaryKey(),
  /** Produktfeed: geheimer Teil der Feed-Adresse, „Neue URL erzeugen“ tauscht ihn aus */
  feedToken: text().notNull(),
  feedEnabled: boolean().notNull().default(true),
  /** Marke im Feed; leer = Firmenname */
  feedBrand: text().notNull().default(""),
  /** Conversions „Aktiv“ */
  conversionsEnabled: boolean().notNull().default(false),
  pixelId: text().notNull().default(""),
  /** oaiq("measure", "order_created") auf der Danke-Seite */
  pixelOrder: boolean().notNull().default(true),
  /** Conversions API (Server) */
  serverEnabled: boolean().notNull().default(true),
  /** API-Schlüssel, verschlüsselt mit secret-box (AUTH_SECRET) */
  apiKeyEncrypted: text(),
  /** Bestellstatus, bei denen gesendet wird: new | paid | shipped – je Bestellung nur einmal */
  sendOn: text().array().notNull().default(["paid", "shipped"]),
  /** validate_only: OpenAI prüft nur, zählt nicht */
  validateOnly: boolean().notNull().default(true),
  /** Server-Event nur mit Einwilligung (Kategorie des Cookie-Banners) beim Checkout */
  consentRequired: boolean().notNull().default(true),
  consentCategory: text().notNull().default("marketing"),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedBy: text(),
});

/**
 * Eine Zeile je Bestellung aus dem Checkout – zugleich Warteschlange und Protokoll der
 * Conversions API. waiting = wartet auf passenden Status · queued = Job angelegt ·
 * sent · failed · skipped (z. B. keine Einwilligung). Der Primärschlüssel sorgt für „nur einmal“.
 */
export const chatgptAdsConversions = pgTable(
  "chatgpt_ads_conversions",
  {
    tenantId: tenantId(),
    orderId: uuid().notNull(),
    status: text().notNull().default("waiting"),
    /** Einwilligung in die Kategorie zum Zeitpunkt des Checkouts */
    consent: boolean().notNull(),
    /** Klick-Referenz aus dem Cookie __oppref, Browser-Referenz aus __obref (nur mit Einwilligung) */
    oppref: text(),
    obref: text(),
    ipAddress: text(),
    userAgent: text(),
    sourceUrl: text().notNull(),
    /** Auslöser (Bestellstatus) und Testmodus beim Senden */
    trigger: text(),
    validateOnly: boolean(),
    attempts: integer().notNull().default(0),
    httpStatus: integer(),
    response: text(),
    createdAt: createdAt(),
    sentAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.orderId] }),
    foreignKey({
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
      name: "chatgpt_ads_conversions_order_same_tenant",
    }).onDelete("cascade"),
    index().on(t.tenantId, t.createdAt),
  ],
);
