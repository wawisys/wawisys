import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { AppBlockContent, BlockPosition } from "../app-block-rules.js";
import { user } from "./auth.js";
import { products } from "./catalog.js";
import { createdAt, updatedAt } from "./columns.js";
import { tenantId, tenants } from "./tenant.js";

/**
 * Eigene Apps (Sprint F1): gehören der Firma des Entwicklers. Ungeprüft, darum höchstens mit einer
 * fremden Firma verbunden – die erste, die zustimmt (`claim_custom_app`).
 */
export const customApps = pgTable(
  "custom_apps",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    clientId: text().notNull(),
    /** SHA-256 des Client-Geheimnisses */
    secretHash: text().notNull(),
    name: text().notNull(),
    redirectUrl: text().notNull(),
    privacyUrl: text(),
    scopes: text().array().notNull(),
    webhookUrl: text(),
    webhookEvents: text().array().notNull(),
    /** Eigene Seite der App in der Verwaltung (Sprint F2), im iFrame */
    pageUrl: text(),
    /** Liefert den Block auf der Artikelseite im Shop (Sprint F3) */
    blockUrl: text(),
    customerTenantId: uuid().references(() => tenants.id, { onDelete: "set null" }),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex().on(t.clientId), index().on(t.tenantId), index().on(t.customerTenantId)],
);

/**
 * Verbindung einer eigenen App mit einer Firma. Hält fest, wozu die Firma zugestimmt hat; ändert
 * der Entwickler die App, gilt das erst nach einer neuen Zustimmung. Entfernte bleiben als Verlauf.
 */
export const customAppInstallations = pgTable(
  "custom_app_installations",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    /** null = Entwickler hat die App gelöscht */
    appId: uuid().references(() => customApps.id, { onDelete: "set null" }),
    appName: text().notNull(),
    developerName: text().notNull(),
    redirectUrl: text().notNull(),
    privacyUrl: text(),
    scopes: text().array().notNull(),
    webhookUrl: text(),
    webhookEvents: text().array().notNull(),
    pageUrl: text(),
    blockUrl: text(),
    /** Wo der Block im Shop steht (BLOCK_POSITIONS); null = nicht zeigen. Wählt die Firma. */
    blockPosition: text().$type<BlockPosition>(),
    /** Schlüssel, mit dem wawisys den Ausweis für die App-Seite signiert (verschlüsselt, F2) */
    sessionSecretEncrypted: text(),
    /** Einmaliger Code nach der Zustimmung (SHA-256), wird gegen den Zugang getauscht */
    codeHash: text(),
    codeExpiresAt: timestamp({ withTimezone: true }),
    codeChallenge: text(),
    /** Zugang der App (SHA-256); null = noch nicht abgeholt oder entfernt */
    tokenHash: text(),
    installedBy: text().references(() => user.id, { onDelete: "set null" }),
    installedAt: createdAt(),
    connectedAt: timestamp({ withTimezone: true }),
    lastUsedAt: timestamp({ withTimezone: true }),
    removedAt: timestamp({ withTimezone: true }),
    removedBy: text().references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("custom_app_installations_active")
      .on(t.tenantId, t.appId)
      .where(sql`${t.removedAt} is null`),
    uniqueIndex().on(t.tokenHash),
    uniqueIndex().on(t.codeHash),
    index().on(t.appId),
  ],
);

/**
 * Gespeicherte Blöcke je App und Artikel (Sprint F3). Der Shop liest nur diese Tabelle und wartet
 * nie auf eine App; `requestedAt` merkt vor, was der Worker im Hintergrund holen soll.
 */
export const appBlocks = pgTable(
  "app_blocks",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    installationId: uuid()
      .notNull()
      .references(() => customAppInstallations.id, { onDelete: "cascade" }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** null = noch nicht geladen oder kein Block für diesen Artikel */
    content: jsonb().$type<AppBlockContent>(),
    fetchedAt: timestamp({ withTimezone: true }),
    nextFetchAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    requestedAt: timestamp({ withTimezone: true }),
    error: text(),
  },
  (t) => [
    uniqueIndex().on(t.installationId, t.productId),
    index().on(t.productId),
    index().on(t.tenantId),
    index("app_blocks_due")
      .on(t.requestedAt)
      .where(sql`${t.requestedAt} is not null`),
  ],
);
