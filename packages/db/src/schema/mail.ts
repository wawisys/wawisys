import { pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/**
 * Mailvorlagen (Sprint S9, Schritt 2): eigene Texte je Firma und Mail. Leere Felder = Standard;
 * Regeln in mail-template-rules.ts. RLS in Migration 0078.
 */
export const mailTemplates = pgTable(
  "mail_templates",
  {
    tenantId: tenantId(),
    /** Schlüssel aus MAIL_TEMPLATES, z. B. subscription_reminder */
    key: text().notNull(),
    subject: text().notNull().default(""),
    heading: text().notNull().default(""),
    intro: text().notNull().default(""),
    outro: text().notNull().default(""),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.key] })],
);
