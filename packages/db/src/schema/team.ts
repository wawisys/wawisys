import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { Role } from "../roles.js";
import { user } from "./auth.js";
import { createdAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/*
 * Team (Sprint C7, ENTSCHEIDUNGEN.md, Punkt 27): Einladungen per E-Mail und ein Verlauf, wer wen
 * wann eingeladen, geändert oder entfernt hat. Einladungs-Links liegen nur als Hash vor.
 */

const roleCheck = (column: unknown) =>
  sql`${column} in ('owner', 'admin', 'warehouse', 'shipping', 'accounting', 'support')`;

export const invitations = pgTable(
  "invitations",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    email: text().notNull(),
    role: text().$type<Role>().notNull(),
    tokenHash: text().notNull(),
    invitedBy: text().references(() => user.id, { onDelete: "set null" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    acceptedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.tokenHash),
    index().on(t.tenantId, t.createdAt),
    check("invitations_role", roleCheck(t.role)),
    check("invitations_email_lowercase", sql`${t.email} = lower(${t.email})`),
  ],
);

/** invited, invitation_revoked, joined, role_changed, removed */
export const teamEvents = pgTable(
  "team_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    action: text().notNull(),
    /** Wer es getan hat (null: die Person selbst, z. B. beim Annehmen) */
    actorId: text().references(() => user.id, { onDelete: "set null" }),
    /** Betroffene Person als E-Mail – bleibt lesbar, auch wenn das Konto gelöscht ist */
    targetEmail: text().notNull(),
    role: text().$type<Role>(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.tenantId, t.createdAt)],
);
