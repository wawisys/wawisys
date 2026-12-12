import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RESERVED_ROOT_PATHS } from "@wawisys/db/content";
import { LEGAL_PAGES } from "@wawisys/db/legal";

// Inhaltsseiten liegen direkt hinter der Domain; eine neue Route darf keine Seite verdecken
describe("reservierte Pfade für Inhaltsseiten", () => {
  it("enthalten jede Route des Shops und jede Rechtsseite", () => {
    const dir = path.join(import.meta.dirname, "../app/site/[key]");
    const routes = readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith("[") && !e.name.startsWith("("))
      .map((e) => e.name)
      .filter((name) => !name.includes("."));
    const legal = Object.values(LEGAL_PAGES).map((p) => p.path);
    for (const name of [...routes, ...legal]) expect(RESERVED_ROOT_PATHS, name).toContain(name);
  });
});
