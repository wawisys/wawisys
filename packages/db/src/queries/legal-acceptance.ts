import { and, desc, eq } from "drizzle-orm";
import type { Executor } from "../client.js";
import { legalAcceptances, user } from "../schema/index.js";

/*
 * Zustimmung zu AGB und AVV (Stände aus @wawisys/legal, hier nur als Werte übergeben). Ohne
 * withTenant – es geht um die Person, nicht um eine Firma; immer mit der eigenen user_id aufrufen.
 */

export type LegalVersions = Record<string, string>;

/** Gibt es die Person? Better Auth liefert bei bekannter Adresse eine erfundene ID (Registrierung). */
export async function userExists(db: Executor, userId: string): Promise<boolean> {
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.id, userId)).limit(1);
  return row !== undefined;
}

/** Zustimmung festhalten; dieselbe Person, dasselbe Dokument, derselbe Stand zählt einmal */
export async function recordAcceptances(
  db: Executor,
  userId: string,
  versions: LegalVersions,
): Promise<void> {
  const rows = Object.entries(versions).map(([document, version]) => ({
    userId,
    document,
    version,
  }));
  if (rows.length === 0) return;
  await db.insert(legalAcceptances).values(rows).onConflictDoNothing();
}

export interface Acceptance {
  document: string;
  version: string;
  acceptedAt: Date;
}

/** Alle Zustimmungen einer Person, neueste zuerst */
export async function listAcceptances(db: Executor, userId: string): Promise<Acceptance[]> {
  return db
    .select({
      document: legalAcceptances.document,
      version: legalAcceptances.version,
      acceptedAt: legalAcceptances.acceptedAt,
    })
    .from(legalAcceptances)
    .where(eq(legalAcceptances.userId, userId))
    .orderBy(desc(legalAcceptances.acceptedAt));
}

/** Dokumente, deren aktuellem Stand die Person noch nicht zugestimmt hat */
export async function missingAcceptances(
  db: Executor,
  userId: string,
  current: LegalVersions,
): Promise<string[]> {
  const missing: string[] = [];
  for (const [document, version] of Object.entries(current)) {
    const [row] = await db
      .select({ id: legalAcceptances.id })
      .from(legalAcceptances)
      .where(
        and(
          eq(legalAcceptances.userId, userId),
          eq(legalAcceptances.document, document),
          eq(legalAcceptances.version, version),
        ),
      )
      .limit(1);
    if (!row) missing.push(document);
  }
  return missing;
}
