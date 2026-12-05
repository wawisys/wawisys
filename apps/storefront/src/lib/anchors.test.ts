import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CSS_ANCHORS } from "@wawisys/db";

/*
 * Ankerpunkte für Zusatz-CSS (Sprint G6) sind eine Zusage an die Händler: Wer sie umbenennt oder
 * entfernt, bricht deren Shops. Und an geschützten Stellen (Kasse, Preise, Rechtstexte) darf es
 * keine geben.
 */
const SRC = path.resolve(__dirname, "..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx$/.test(name) && !name.includes(".test.") ? [full] : [];
  });
}

const sources = files(SRC).map((file) => ({ file, text: readFileSync(file, "utf8") }));

describe("Ankerpunkte für Zusatz-CSS", () => {
  it("jeder dokumentierte Ankerpunkt steht im Shop", () => {
    const all = sources.map((s) => s.text).join("\n");
    for (const anchor of Object.keys(CSS_ANCHORS)) {
      expect(all, anchor).toContain(`data-wws="${anchor}"`);
    }
  });

  it("nur dokumentierte Ankerpunkte, keine in Kasse, Zahlung, Bestellung, Widerruf, Preisen", () => {
    for (const { file, text } of sources) {
      for (const m of text.matchAll(/data-wws="([^"]+)"/g)) {
        expect(Object.keys(CSS_ANCHORS), `${file}: ${m[1]}`).toContain(m[1]);
      }
      const rel = path.relative(SRC, file);
      if (
        /kasse|zahlung|bestellung|vertrag-widerrufen|kuendigen|abo\/|price\.tsx|cart\.tsx|legal/.test(
          rel,
        )
      ) {
        expect(text, rel).not.toContain("data-wws=");
      }
    }
  });
});
