import { sql } from "drizzle-orm";
import {
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Permission } from "../roles.js";
import { user } from "./auth.js";
import { createdAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/*
 * App-Marktplatz (Sprint F1, ENTSCHEIDUNGEN.md, Punkt 31). Der Katalog liegt als Code in
 * packages/apps; hier steht nur, was ein Tenant installiert hat. Jede Installation ist eine
 * Zeile, die nicht gelöscht und außer dem Entfernen nicht geändert wird – sie ist zugleich der
 * Verlauf (wer hat wann installiert bzw. entfernt). Neu installieren = neue Zeile.
 */
export const appInstallations = pgTable(
  "app_installations",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    appId: text().notNull(),
    /** Beim Installieren freigegebene Rechte – nie mehr, als die installierende Person hat */
    grantedPermissions: text().array().$type<Permission[]>().notNull(),
    installedBy: text().references(() => user.id, { onDelete: "set null" }),
    installedAt: createdAt(),
    uninstalledAt: timestamp({ withTimezone: true }),
    uninstalledBy: text().references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    // Höchstens eine aktive Installation je App
    uniqueIndex("app_installations_active")
      .on(t.tenantId, t.appId)
      .where(sql`${t.uninstalledAt} is null`),
    index().on(t.tenantId, t.installedAt),
  ],
);

/** „Benachrichtigen, wenn verfügbar“ für Apps im Status „Bald“ – nur ein Eintrag, keine Mail */
export const appWaitlist = pgTable(
  "app_waitlist",
  {
    tenantId: tenantId(),
    appId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.appId, t.userId] })],
);
