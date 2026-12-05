import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const page = (name: string) =>
  readFileSync(path.join(import.meta.dirname, name, "page.tsx"), "utf8");

/* Rechtstexte: Abmahnfallen und Betreiber (Len, 27.10.2026) */
describe("Rechtstexte der Website", () => {
  it("Impressum ohne Link auf die eingestellte EU-OS-Plattform", () => {
    expect(page("impressum")).not.toMatch(/ec\.europa\.eu\/consumers\/odr/);
  });

  it("kein Text nennt noch den alten Betreiber", () => {
    for (const name of ["impressum", "agb", "datenschutz", "avv", "unterauftragsverarbeiter"]) {
      expect(page(name)).not.toMatch(/e\.K\.|HRA 131627/);
    }
  });

  it("AGB verweisen auf den AVV", () => {
    expect(page("agb")).toContain('href="/avv"');
  });
});
