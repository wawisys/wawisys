import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns.js";
import type { MenuItem } from "../menu-rules.js";
import { tenantId } from "./tenant.js";
import type { SeoFaqItem } from "../seo-rules.js";

/**
 * Inhaltsseiten und Blog (Phase U, U3). Text im eigenen, geprüften Format (content-rules.ts) –
 * kein HTML. Eine Seite liegt unter /<slug> (contentPath), ein Beitrag unter /blog/<slug>. RLS in
 * Migration 0074.
 */
export const contentPages = pgTable(
  "content_pages",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    /** page = Seite, post = Blogbeitrag */
    kind: text().$type<"page" | "post">().notNull(),
    slug: text().notNull(),
    title: text().notNull(),
    body: text().notNull().default(""),
    /** Kurzbeschreibung für Übersicht und Suchmaschinen */
    excerpt: text().notNull().default(""),
    /** Erstes Bild (Pfad unter /media) für Übersicht und Teilen */
    coverPath: text(),
    /** draft = nur im Admin, published = im Shop */
    status: text().$type<"draft" | "published">().notNull().default("draft"),
    publishedAt: timestamp({ withTimezone: true }),
    /** Nur Seiten: Link in Kopf- oder Fußzeile */
    menu: text().$type<"none" | "header" | "footer">().notNull().default("none"),
    position: integer().notNull().default(0),
    /** Woher die Seite kommt (Umzug, U3b): z. B. „wordpress“; leer = im Admin angelegt */
    source: text().notNull().default(""),
    /** Hinweis aus dem Umzug, z. B. „Rechtsseite – nicht veröffentlichen, unter Rechtstexte prüfen“ */
    note: text().notNull().default(""),
    /** SEO-Bereich: eigener Seitentitel und Meta-Beschreibung; leer = automatisch */
    seoTitle: text().notNull().default(""),
    seoDescription: text().notNull().default(""),
    /** Hauptkeyword: soll in Titel, Beschreibung, Überschrift, Adresse und Text stehen */
    seoKeyword: text().notNull().default(""),
    /** GEO: häufige Fragen der Seite – sichtbar im Shop und als FAQPage (seo-rules.ts) */
    seoFaq: jsonb().$type<SeoFaqItem[]>().notNull().default([]),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.tenantId, t.kind, t.slug),
    index().on(t.tenantId, t.kind, t.status),
    check("content_pages_kind", sql`${t.kind} in ('page', 'post')`),
    check("content_pages_status", sql`${t.status} in ('draft', 'published')`),
    check("content_pages_menu", sql`${t.menu} in ('none', 'header', 'footer')`),
    check("content_pages_slug", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
  ],
);

/**
 * Menüs des Shops (Phase N, N2): eine Zeile je Ort (Kopfzeile, Fußzeile 1 und 2). Ohne Zeile gilt das
 * Standardmenü (menu-rules.ts). Einträge als JSON, geprüft im Admin. RLS in Migration 0076.
 */
export const shopMenus = pgTable(
  "shop_menus",
  {
    tenantId: tenantId(),
    location: text().$type<"header" | "footer" | "footer2">().notNull(),
    items: jsonb().$type<MenuItem[]>().notNull().default([]),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.location] }),
    check("shop_menus_location", sql`${t.location} in ('header', 'footer', 'footer2')`),
  ],
);
