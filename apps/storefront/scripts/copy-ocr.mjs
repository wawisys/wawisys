// Texterkennung und Barcode-Leser für die Kamera-Suche (Sprint Q9) vom eigenen Server statt aus
// einem CDN: kopiert die Dateien aus node_modules nach public/ocr/ (nicht im Repo, ~15 MB).
// Läuft vor `next dev` und `next build`.
import { copyFileSync, mkdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(here, "..");

// Paketordner: direkte Abhängigkeiten liegen in node_modules, deren Abhängigkeiten (pnpm) daneben
const direct = (pkg) => realpathSync(path.join(app, "node_modules", pkg));
const beside = (dir, pkg) => realpathSync(path.join(path.dirname(dir), pkg));

const tesseract = direct("tesseract.js");
const core = beside(tesseract, "tesseract.js-core");
const lang = direct("@tesseract.js-data/eng");
const zxing = beside(direct("barcode-detector"), "zxing-wasm");

/** Quelle → Ziel unter public/ocr */
export const OCR_FILES = [
  [path.join(tesseract, "dist/worker.min.js"), "worker.min.js"],
  // Nur LSTM: die Sprachdaten „best_int“ brauchen kein altes Tesseract
  ...["", "-simd", "-relaxedsimd"].map((v) => [
    path.join(core, `tesseract-core${v}-lstm.wasm.js`),
    `core/tesseract-core${v}-lstm.wasm.js`,
  ]),
  [path.join(lang, "4.0.0_best_int/eng.traineddata.gz"), "lang/eng.traineddata.gz"],
  [path.join(zxing, "dist/reader/zxing_reader.wasm"), "zxing_reader.wasm"],
];

export function copyOcr(target = path.join(app, "public/ocr")) {
  for (const [from, to] of OCR_FILES) {
    const dest = path.join(target, to);
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(from, dest);
  }
  return target;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) copyOcr();
