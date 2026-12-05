import { createDb } from "@wawisys/db";

/*
 * Direkter Zugriff der Tests auf die Entwicklungs-DB (Besitzer-Rolle) – nur für Vor- und
 * Nachbereitung und um Wartezeiten zu überspringen, nie für die geprüften Schritte selbst.
 */

export const OWNER_URL =
  process.env.MIGRATION_DATABASE_URL ??
  "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys";
export const APP_URL =
  process.env.DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys";

type Sql = ReturnType<typeof createDb>["$client"];

export async function withOwner<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
  const db = createDb(OWNER_URL, { max: 1 });
  try {
    return await fn(db.$client);
  } finally {
    await db.$client.end();
  }
}

/**
 * Bitte um Bewertung sofort fällig machen statt „x Tage nach dem Versand“ – der Job-Worker der
 * Verwaltung verschickt sie dann innerhalb weniger Sekunden.
 */
export async function makeReviewRequestDue(email: string): Promise<number> {
  return withOwner(async (sql) => {
    const rows = await sql<{ id: string }[]>`
      update review_requests set due_at = now() - interval '1 minute'
      where email = ${email} and sent_at is null returning id`;
    await sql`update jobs set run_after = now() - interval '1 minute'
      where status = 'queued' and payload->>'requestId' in ${sql(rows.map((r) => r.id))}`;
    return rows.length;
  });
}
