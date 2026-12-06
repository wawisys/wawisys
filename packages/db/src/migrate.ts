import { sql } from "drizzle-orm";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { rekeySecrets } from "./rekey.js";
import { secretKeysFromEnv } from "./secret-box.js";

/** Wendet offene Migrationen an – als Besitzer-Rolle (MIGRATION_DATABASE_URL). */
const url =
  process.env.MIGRATION_DATABASE_URL ??
  "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys";

const db = createDb(url, { max: 1 });

/**
 * Im Container-Stack startet die App oft vor der Datenbank (auf mittwald gibt es keine
 * Startreihenfolge), und beim ersten Start legt Postgres erst noch die Rollen an.
 */
async function waitForDatabase(timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await db.execute(sql`select 1`);
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      console.log("Warte auf die Datenbank …");
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
}

try {
  await waitForDatabase();
  const result = await runMigrations(db);
  for (const tag of result.late) {
    console.warn(
      `Migration ${tag} nachgeholt: Sie ist älter als die zuletzt ausgeführte (z. B. nach dem Zusammenführen mit eigenen Migrationen, docs/EIGENE-VERSION.md).`,
    );
  }
  console.log(
    result.applied.length > 0
      ? `Migrationen angewendet: ${result.applied.join(", ")}`
      : "Migrationen: alles aktuell",
  );
  // Geheimnisse gewechselt? Solange *_PREVIOUS gesetzt ist, verschlüsselte Werte auf den aktiven
  // Schlüssel von ENCRYPTION_KEYS bringen (rekey.ts, idempotent). Ohne Wechsel: upgrade-secrets.js.
  if (process.env.PAYMENT_SECRET_PREVIOUS || process.env.AUTH_SECRET_PREVIOUS) {
    // Ein Fehler hier hält den Start nicht auf – der nächste Start versucht es erneut
    try {
      const keys = secretKeysFromEnv(process.env, process.env.AUTH_SECRET ?? "");
      const r = await rekeySecrets(db, keys);
      console.log(
        `Geheimnisse: ${r.rekeyed} neu verschlüsselt, ${r.current} schon aktuell, ${r.unreadable} unlesbar`,
      );
    } catch (error) {
      console.error("Umschlüsseln fehlgeschlagen:", error instanceof Error ? error.message : error);
    }
  }
} catch (error) {
  console.error("Migration fehlgeschlagen:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
