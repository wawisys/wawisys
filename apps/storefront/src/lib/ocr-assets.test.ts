import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ZXING_WASM_SHA256 } from "barcode-detector/ponyfill";
import { describe, expect, it } from "vitest";
// @ts-expect-error – Skript ohne Typen
import { copyOcr, OCR_FILES } from "../../scripts/copy-ocr.mjs";

/*
 * Kamera-Suche (Sprint Q9): Texterkennung und Barcode-Leser kommen vom eigenen Server. Das Skript
 * kopiert sie beim Bauen aus node_modules; passt nach einem Update ein Pfad nicht mehr, scheitert
 * dieser Test statt der Kamera beim Kunden.
 */
describe("Dateien der Kamera-Suche", () => {
  it("liegen alle in node_modules und landen in public/ocr", () => {
    const target = mkdtempSync(path.join(tmpdir(), "ocr-"));
    try {
      copyOcr(target);
      for (const [from, to] of OCR_FILES as [string, string][]) {
        expect(existsSync(from), from).toBe(true);
        expect(readFileSync(path.join(target, to)).equals(readFileSync(from))).toBe(true);
      }
      // Barcode-Leser passt zur installierten Version von barcode-detector
      const wasm = readFileSync(path.join(target, "zxing_reader.wasm"));
      expect(createHash("sha256").update(wasm).digest("hex")).toBe(ZXING_WASM_SHA256);
    } finally {
      rmSync(target, { recursive: true, force: true });
    }
  });

  it("Texterkennung und Kern haben dieselbe Hauptversion", () => {
    const root = path.join(import.meta.dirname, "../..");
    const tesseract = JSON.parse(
      readFileSync(path.join(root, "node_modules/tesseract.js/package.json"), "utf8"),
    ) as { version: string };
    const core = (OCR_FILES as [string, string][]).find(([, to]) => to.startsWith("core/"))![0];
    const corePkg = JSON.parse(
      readFileSync(path.join(path.dirname(core), "package.json"), "utf8"),
    ) as { version: string };
    expect(corePkg.version.split(".")[0]).toBe(tesseract.version.split(".")[0]);
  });
});
