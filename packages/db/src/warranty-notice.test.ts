import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RESERVED_ROOT_PATHS } from "./content-rules.js";
import { WARRANTY_PATH, WARRANTY_TEXT } from "./warranty-notice.js";

const root = path.resolve(import.meta.dirname, "../../..");
const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

describe("EU-Mitteilung zur gesetzlichen Gewährleistung", () => {
  // Anhang I, Erläuterung 1: Keines der Elemente ist editierbar. Schlägt ein Test fehl, wurde eine
  // Datei verändert (z. B. durch Formatierer oder Optimierer) – Original der Kommission einsetzen.
  const svg = readFileSync(
    path.join(root, "apps/storefront/src/assets/gesetzliche-gewaehrleistung.svg"),
    "utf8",
  ).replace(/\r\n/g, "\n");

  it("liegt unverändert bei", () => {
    expect(sha(svg)).toBe("0cd4a9bb4366b4a9c3f1bb20ae4d5663c177aebe26503e8871d7a36ef6525b39");
    const pdf = readFileSync(
      path.join(root, "apps/admin/assets/recht/gesetzliche-gewaehrleistung.pdf"),
    );
    expect(sha(pdf)).toBe("1aa13d2557aff2d107fce73c3c0f5ba6ebeb0cbc86e4fe2f7311a6a1d3be1182");
  });

  it("nennt Vorleseprogrammen denselben Wortlaut", () => {
    const plain = (s: string) => s.replace(/[^\p{L}]/gu, "");
    const spoken = plain(WARRANTY_TEXT);
    const lines = [...svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((m) => plain(m[1]!));
    expect(lines.length).toBeGreaterThan(30);
    for (const line of lines) expect(spoken.toLowerCase()).toContain(line.toLowerCase());
  });

  it("belegt ihre Adresse im Shop", () => {
    expect(RESERVED_ROOT_PATHS.has(WARRANTY_PATH)).toBe(true);
  });
});
