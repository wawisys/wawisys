import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Keine Hex-Farben in Komponenten – nur Design-Tokens aus packages/ui/src/styles.css.
const HEX = "/#[0-9a-fA-F]{3,8}\\b/";
const noHexMessage = "Keine Hex-Werte in Komponenten – Design-Tokens aus @wawisys/ui nutzen.";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: `Literal[value=${HEX}]`, message: noHexMessage },
        { selector: `TemplateElement[value.raw=${HEX}]`, message: noHexMessage },
      ],
    },
  },
  // public/ocr: Texterkennung aus node_modules kopiert (scripts/copy-ocr.mjs)
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "public/ocr/**"]),
]);
