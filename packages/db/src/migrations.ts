import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { readMigrationFiles, type MigrationMeta } from "drizzle-orm/migrator";
import type { Database } from "./client.js";

/*
 * Offene Migrationen anwenden – Ersatz für `migrate()` aus drizzle-orm (Entscheidung 106).
 *
 * Drizzle führt nur Migrationen aus, deren Zeitstempel (`when` im Journal) neuer ist als der der
 * zuletzt ausgeführten. Eine ältere, noch nicht ausgeführte Migration überspringt es still. Das
 * passiert, sobald zwei Entwicklungsstränge zusammenkommen – etwa wenn ein Unternehmen wawisys
 * mit eigenen Migrationen weiterentwickelt und dann ein Update von uns hineinmergt
 * (docs/EIGENE-VERSION.md). Hier zählt deshalb, ob der Zeitstempel einer Migration schon in der
 * Tabelle steht – nicht, ob er neuer ist. Ältere offene Migrationen werden nachgeholt und gemeldet.
 *
 * Tabelle und Inhalt bleiben die von Drizzle (`drizzle.__drizzle_migrations`, Spalte
 * `created_at` = `when`), bestehende Datenbanken laufen ohne Umstellung weiter.
 */

export interface MigrationOptions {
  migrationsFolder?: string;
  migrationsSchema?: string;
  migrationsTable?: string;
}

export interface MigrationResult {
  /** Ausgeführte Migrationen (Tag aus dem Journal, z. B. `0094_beispiel`), in dieser Reihenfolge */
  applied: string[];
  /** Davon nachgeholt: älter als die zuletzt ausgeführte, Drizzle hätte sie übersprungen */
  late: string[];
}

export interface PlannedMigration extends MigrationMeta {
  tag: string;
  late: boolean;
}

const DEFAULT_FOLDER = path.join(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");

/** Welche Migrationen offen sind und welche davon älter als die zuletzt ausgeführte. */
export function planMigrations(
  migrations: (MigrationMeta & { tag: string })[],
  appliedMillis: Iterable<number>,
): PlannedMigration[] {
  const applied = new Set(appliedMillis);
  const newest = applied.size > 0 ? Math.max(...applied) : null;
  return migrations
    .filter((m) => !applied.has(m.folderMillis))
    .map((m) => ({ ...m, late: newest !== null && m.folderMillis < newest }));
}

function readJournalTags(folder: string): Map<number, string> {
  const journal = JSON.parse(readFileSync(path.join(folder, "meta/_journal.json"), "utf8")) as {
    entries: { when: number; tag: string }[];
  };
  return new Map(journal.entries.map((e) => [e.when, e.tag]));
}

/** Offene Migrationen anwenden (als Besitzer-Rolle), alle in einer Transaktion. */
export async function runMigrations(
  db: Database,
  options: MigrationOptions = {},
): Promise<MigrationResult> {
  const folder = options.migrationsFolder ?? DEFAULT_FOLDER;
  const schema = sql.identifier(options.migrationsSchema ?? "drizzle");
  const table = sql.identifier(options.migrationsTable ?? "__drizzle_migrations");
  const tags = readJournalTags(folder);
  const migrations = readMigrationFiles({ migrationsFolder: folder }).map((m) => ({
    ...m,
    tag: tags.get(m.folderMillis) ?? String(m.folderMillis),
  }));

  await db.execute(sql`create schema if not exists ${schema}`);
  await db.execute(
    sql`create table if not exists ${schema}.${table} (id serial primary key, hash text not null, created_at bigint)`,
  );

  return db.transaction(async (tx) => {
    // Zwei Starts gleichzeitig (z. B. zwei Container) warten aufeinander statt doppelt zu migrieren
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('wawisys-migrationen'))`);
    const rows = await tx.execute<{ created_at: string | number | null }>(
      sql`select created_at from ${schema}.${table}`,
    );
    const plan = planMigrations(
      migrations,
      rows.filter((r) => r.created_at !== null).map((r) => Number(r.created_at)),
    );

    for (const m of plan) {
      try {
        for (const statement of m.sql) {
          if (statement.trim()) await tx.execute(sql.raw(statement));
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(
          m.late
            ? `Migration ${m.tag} fehlgeschlagen. Sie wurde nachgeholt, weil sie älter ist als die zuletzt ausgeführte – meist nach dem Zusammenführen zweier Entwicklungsstände (docs/EIGENE-VERSION.md): ${reason}`
            : `Migration ${m.tag} fehlgeschlagen: ${reason}`,
          { cause: error },
        );
      }
      await tx.execute(
        sql`insert into ${schema}.${table} (hash, created_at) values (${m.hash}, ${m.folderMillis})`,
      );
    }

    return { applied: plan.map((m) => m.tag), late: plan.filter((m) => m.late).map((m) => m.tag) };
  });
}
