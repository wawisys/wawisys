import { integer, pgTable, text, unique } from "drizzle-orm/pg-core";
import { createdAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/**
 * Medienbibliothek: Angaben zu Bildern in `tenants/<id>/theme|content` – Name, Alt-Text und Maße.
 * Die Dateien selbst liegen weiter im Speicher (storeImage); ältere Bilder ohne Zeile zeigt die
 * Bibliothek trotzdem an. Produktbilder haben ihre eigene Tabelle (product_images). RLS in 0144.
 */
export const mediaAssets = pgTable(
  "media_assets",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    tenantId: tenantId(),
    /** Pfad ohne Breite und Endung, wie im Design gespeichert */
    basePath: text().notNull(),
    /** Dateiname beim Hochladen, ohne Endung – zum Wiederfinden */
    name: text().notNull().default(""),
    alt: text().notNull().default(""),
    /** Erzeugte Breiten, aufsteigend; leer bei Bildern ohne bekannte Maße */
    widths: integer().array().notNull().default([]),
    width: integer(),
    height: integer(),
    createdAt: createdAt(),
  },
  (t) => [unique("media_assets_path").on(t.tenantId, t.basePath)],
);

export type MediaAsset = typeof mediaAssets.$inferSelect;
