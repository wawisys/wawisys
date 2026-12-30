import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ZXING_WASM_SHA256 } from "barcode-detector/ponyfill";
import { describe, expect, it } from "vitest";

/*
 * Der Scanner lädt den Barcode-Leser vom eigenen Server statt aus einem CDN. Nach einem Update von
 * barcode-detector muss public/scanner/zxing_reader.wasm mit – sonst passt die Datei nicht mehr
 * zum JavaScript. Neu kopieren: node_modules/zxing-wasm/dist/reader/zxing_reader.wasm.
 */
describe("Scanner-WASM", () => {
  it("passt zur installierten Version von barcode-detector", () => {
    const file = fileURLToPath(new URL("../../public/scanner/zxing_reader.wasm", import.meta.url));
    const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
    expect(hash).toBe(ZXING_WASM_SHA256);
  });
});
