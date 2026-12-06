import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";

/*
 * Migrationslauf gegen wawisys_test, mit eigenem Ordner und eigener Tabelle in einem
 * Wegwerf-Schema – die echten Migrationen bleiben unberührt.
 */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const schemaName = `mig_test_${randomUUID().slice(0, 8)}`;
const folder = mkdtempSync(path.join(tmpdir(), "wawisys-mig-"));
const options = { migrationsFolder: folder, migrationsSchema: schemaName };

function writeJournal(entries: { tag: string; when: number; sql: string }[]) {
  mkdirSync(path.join(folder, "meta"), { recursive: true });
  for (const e of entries) writeFileSync(path.join(folder, `${e.tag}.sql`), e.sql);
  writeFileSync(
    path.join(folder, "meta/_journal.json"),
    JSON.stringify({
      version: "7",
      dialect: "postgresql",
      entries: entries.map((e, idx) => ({
        idx,
        version: "7",
        when: e.when,
        tag: e.tag,
        breakpoints: true,
      })),
    }),
  );
}

const t = (name: string) => `"${schemaName}"."${name}"`;
const first = { tag: "0001_wawisys", when: 1_000, sql: `create table ${t("a")} (id int);` };
const ownLater = { tag: "0002_eigene", when: 3_000, sql: `create table ${t("c")} (id int);` };
const upstreamOlder = {
  tag: "0003_update",
  when: 2_000,
  sql: `create table ${t("b")} (id int);\n--> statement-breakpoint\ninsert into ${t("b")} values (1);`,
};

async function tableExists(name: string): Promise<boolean> {
  const rows = await owner.execute<{ ok: boolean }>(
    sql`select to_regclass(${`${schemaName}.${name}`}) is not null as ok`,
  );
  return rows[0]?.ok === true;
}

afterAll(async () => {
  await owner.execute(sql.raw(`drop schema if exists "${schemaName}" cascade`));
  await owner.$client.end();
  rmSync(folder, { recursive: true, force: true });
});

describe("runMigrations", () => {
  it("wendet offene Migrationen an und meldet sie", async () => {
    await owner.execute(sql.raw(`create schema "${schemaName}"`));
    writeJournal([first, ownLater]);
    const r = await runMigrations(owner, options);
    expect(r).toEqual({ applied: ["0001_wawisys", "0002_eigene"], late: [] });
    expect(await tableExists("a")).toBe(true);
    expect(await tableExists("c")).toBe(true);
  });

  it("holt eine ältere Migration nach, die erst per Merge dazukommt", async () => {
    // Drizzles migrate() hätte 0003 übersprungen: Zeitstempel 2000 < zuletzt ausgeführt 3000
    writeJournal([first, ownLater, upstreamOlder]);
    const r = await runMigrations(owner, options);
    expect(r).toEqual({ applied: ["0003_update"], late: ["0003_update"] });
    expect(await tableExists("b")).toBe(true);
    const rows = await owner.execute<{ n: number }>(
      sql.raw(`select count(*)::int as n from ${t("b")}`),
    );
    expect(rows[0]?.n).toBe(1);
  });

  it("zweiter Lauf: nichts mehr zu tun", async () => {
    expect(await runMigrations(owner, options)).toEqual({ applied: [], late: [] });
  });

  it("Fehler in einer nachgeholten Migration: klare Meldung, nichts halb angewendet", async () => {
    const broken = { tag: "0004_kaputt", when: 2_500, sql: `create table ${t("a")} (id int);` };
    const fine = { tag: "0005_neu", when: 4_000, sql: `create table ${t("d")} (id int);` };
    writeJournal([first, ownLater, upstreamOlder, broken, fine]);
    await expect(runMigrations(owner, options)).rejects.toThrow(/0004_kaputt.*nachgeholt/);
    // Alles in einer Transaktion: auch die neuere 0005 ist nicht angewendet
    expect(await tableExists("d")).toBe(false);
  });
});
