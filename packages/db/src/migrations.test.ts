import { describe, expect, it } from "vitest";
import { planMigrations } from "./migrations.js";

const m = (tag: string, folderMillis: number) => ({
  tag,
  folderMillis,
  hash: tag,
  sql: [],
  bps: true,
});

describe("planMigrations", () => {
  const journal = [m("0001_a", 1000), m("0002_b", 2000), m("0003_c", 3000)];

  it("leere Datenbank: alle offen, keine nachgeholt", () => {
    const plan = planMigrations(journal, []);
    expect(plan.map((p) => p.tag)).toEqual(["0001_a", "0002_b", "0003_c"]);
    expect(plan.some((p) => p.late)).toBe(false);
  });

  it("nur die neuen sind offen", () => {
    const plan = planMigrations(journal, [1000, 2000]);
    expect(plan.map((p) => [p.tag, p.late])).toEqual([["0003_c", false]]);
  });

  it("ältere, noch nicht ausgeführte Migration wird nachgeholt statt übersprungen", () => {
    // Eigene Migration (3000) lief schon, die ältere aus dem Update (2000) kam erst per Merge dazu
    const plan = planMigrations(journal, [1000, 3000]);
    expect(plan.map((p) => [p.tag, p.late])).toEqual([["0002_b", true]]);
  });

  it("alles ausgeführt: nichts zu tun", () => {
    expect(planMigrations(journal, [1000, 2000, 3000])).toEqual([]);
  });
});
