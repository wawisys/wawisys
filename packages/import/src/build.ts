import { isValidEan, parsePrice, type OptionValues, type ProductOption } from "@wawisys/db/catalog";
import type { Mapping } from "./fields.js";

/*
 * Zeilen → Artikelgruppen mit Varianten. Ohne Datenbank: Probelauf und Import nutzen dieselbe
 * Prüfung. Fehlerhafte Zeilen machen ihre ganze Gruppe ungültig (ein Artikel wird nie halb
 * importiert); andere Gruppen laufen weiter.
 */

export interface ImportVariant {
  /** Zeilennummer wie in Excel (Kopfzeile = 1) */
  line: number;
  sku: string;
  ean: string | null;
  /** null = nicht angegeben (beim Aktualisieren bleibt der alte Preis) */
  priceGross: number | null;
  taxRate: number | null;
  optionValues: OptionValues;
  stock: number | null;
  minStock: number | null;
  /** Lagerplatz im Standard-Lager (M1); fehlt/null = bleibt wie er ist */
  bin?: string | null;
  /** Versandgewicht in Gramm; null = nicht angegeben (bleibt beim Aktualisieren) */
  weight: number | null;
}

export interface ImportGroup {
  key: string;
  /** Nur beim Anlegen: gewünschter Slug (Shopify-Handle) */
  slug?: string | null;
  /** Erste Zeile der Gruppe, für Fehlermeldungen */
  line: number;
  title: string | null;
  description: string | null;
  category: string | null;
  active: boolean | null;
  options: ProductOption[];
  variants: ImportVariant[];
}

export interface RowError {
  line: number;
  message: string;
}

export interface BuildResult {
  groups: ImportGroup[];
  errors: RowError[];
  /** Zeilen in gültigen Gruppen */
  validRows: number;
}

const TRUE = new Set([
  "ja",
  "j",
  "yes",
  "y",
  "1",
  "true",
  "wahr",
  "x",
  "aktiv",
  "active",
  "published",
]);
const FALSE = new Set([
  "nein",
  "n",
  "no",
  "0",
  "false",
  "falsch",
  "inaktiv",
  "inactive",
  "draft",
  "archived",
]);

export function parseBool(value: string): boolean | null | "invalid" {
  const v = value.trim().toLowerCase();
  if (v === "") return null;
  if (TRUE.has(v)) return true;
  if (FALSE.has(v)) return false;
  return "invalid";
}

/** „19“, „19 %“, „19,0“, „0,19“, „0.07“ → 19/7/0; null = leer; "invalid" sonst */
export function parseTaxRate(value: string): number | null | "invalid" {
  const v = value.trim().replace("%", "").replace(",", ".").trim();
  if (v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return "invalid";
  const percent = n > 0 && n < 1 ? Math.round(n * 100) : Math.round(n);
  return [19, 7, 0].includes(percent) ? percent : "invalid";
}

/** Ganze Zahl ≥ 0 („12“, „12,0“); null = leer */
export function parseCount(value: string): number | null | "invalid" {
  const v = value.trim().replace(/\./g, "").replace(",", ".");
  if (v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : "invalid";
}

/** Gewicht in Gramm aus „500“ (g) bzw. „0,5“ (kg); leer = null */
export function parseWeight(grams: string, kg: string): number | null | "invalid" {
  const g = grams.trim();
  if (g) {
    const n = Number(g.replace(",", "."));
    return Number.isFinite(n) && n >= 0 && n <= 1_000_000 ? Math.round(n) : "invalid";
  }
  const k = kg.trim();
  if (!k) return null;
  const n = Number(k.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 1000) : "invalid";
}

export function buildGroups(headers: string[], rows: string[][], mapping: Mapping): BuildResult {
  const errors: RowError[] = [];
  const cell = (row: string[], field: keyof Mapping) => {
    const i = mapping[field];
    return i === undefined ? "" : (row[i] ?? "").trim();
  };
  if (mapping.sku === undefined) {
    return {
      groups: [],
      errors: [{ line: 1, message: "Die Spalte für die SKU ist nicht zugeordnet." }],
      validRows: 0,
    };
  }
  if (mapping.title === undefined && mapping.group === undefined) {
    return {
      groups: [],
      errors: [{ line: 1, message: "Bitte Titel oder Gruppe zuordnen." }],
      validRows: 0,
    };
  }

  // invalid: Gruppe hat Fehler; slotNames: Optionsname je Spalte (Shopify schreibt ihn nur in
  // die erste Zeile eines Handles, Folgezeilen übernehmen ihn)
  const groups = new Map<string, ImportGroup & { invalid: boolean; slotNames: string[] }>();
  const skuLines = new Map<string, number>();
  const optionSlots = [1, 2, 3] as const;

  rows.forEach((row, index) => {
    const line = index + 2;
    const fail = (message: string) => errors.push({ line, message });
    const key = (mapping.group !== undefined ? cell(row, "group") : "") || cell(row, "title");
    if (!key) return fail("Titel bzw. Gruppe fehlt.");

    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        line,
        title: null,
        description: null,
        category: null,
        active: null,
        options: [],
        variants: [],
        invalid: false,
        slotNames: [],
      };
      groups.set(key, group);
    }
    const before = errors.length;
    // Artikelfelder: erster nicht leerer Wert der Gruppe (Shopify füllt nur die erste Zeile)
    group.title ??= cell(row, "title") || null;
    group.description ??= cell(row, "description") || null;
    group.category ??= cell(row, "category") || null;
    if (group.active === null) {
      const active = parseBool(cell(row, "active"));
      if (active === "invalid") fail(`„${cell(row, "active")}“ ist kein Ja/Nein-Wert für „Aktiv“.`);
      else group.active = active;
    }

    const sku = cell(row, "sku");
    if (!sku) fail("SKU fehlt.");
    else if (sku.length > 64) fail("SKU ist länger als 64 Zeichen.");
    else if (skuLines.has(sku.toLowerCase()))
      fail(`SKU „${sku}“ steht schon in Zeile ${skuLines.get(sku.toLowerCase())}.`);
    else skuLines.set(sku.toLowerCase(), line);

    const eanText = cell(row, "ean").replace(/\s/g, "");
    // Excel macht aus langen Zahlen gern „4,00638E+12“ – das ist nicht mehr zu retten
    if (eanText && !isValidEan(eanText))
      fail(`EAN „${eanText}“ ist ungültig (Prüfziffer oder Excel-Zahlenformat).`);

    const priceText = cell(row, "price");
    const priceGross = priceText ? parsePrice(priceText) : null;
    if (priceText && priceGross === null) fail(`Preis „${priceText}“ ist ungültig.`);

    const tax = parseTaxRate(cell(row, "taxRate"));
    if (tax === "invalid")
      fail(`Steuersatz „${cell(row, "taxRate")}“ – erlaubt sind 19, 7 oder 0.`);
    const stock = parseCount(cell(row, "stock"));
    if (stock === "invalid") fail(`Bestand „${cell(row, "stock")}“ ist keine ganze Zahl ≥ 0.`);
    const minStock = parseCount(cell(row, "minStock"));
    if (minStock === "invalid")
      fail(`Mindestbestand „${cell(row, "minStock")}“ ist keine ganze Zahl ≥ 0.`);
    const bin = cell(row, "bin").replace(/\s+/g, " ");
    if (bin.length > 40) fail(`Lagerplatz „${bin}“ hat mehr als 40 Zeichen.`);
    const weight = parseWeight(cell(row, "weight"), cell(row, "weightKg"));
    if (weight === "invalid")
      fail(`Gewicht „${cell(row, "weight") || cell(row, "weightKg")}“ ist keine gültige Zahl.`);

    const optionValues: OptionValues = {};
    for (const n of optionSlots) {
      const valueIndex = mapping[`option${n}Value`];
      if (valueIndex === undefined) continue;
      const value = cell(row, `option${n}Value`);
      if (!value) continue;
      // Name aus der Zeile, sonst aus einer früheren Zeile der Gruppe, sonst der Spaltenname („Größe“)
      const name =
        cell(row, `option${n}Name`) ||
        group.slotNames[n] ||
        headers[valueIndex]?.trim() ||
        `Option ${n}`;
      group.slotNames[n] = name;
      if (name.toLowerCase() === "title" && value.toLowerCase() === "default title") continue; // Shopify ohne Varianten
      optionValues[name] = value;
      let option = group.options.find((o) => o.name === name);
      if (!option) {
        option = { name, values: [] };
        group.options.push(option);
      }
      if (!option.values.includes(value)) option.values.push(value);
    }

    if (errors.length > before) {
      group.invalid = true;
      return;
    }
    group.variants.push({
      line,
      sku,
      ean: eanText || null,
      priceGross,
      taxRate: tax as number | null,
      optionValues,
      stock: stock as number | null,
      minStock: minStock as number | null,
      bin: bin || null,
      weight: weight as number | null,
    });
  });

  // Gruppen-Prüfungen: jede Variante braucht einen Wert für jede Option, Kombinationen eindeutig
  for (const group of groups.values()) {
    if (group.invalid) continue;
    if (group.options.length > 3) {
      errors.push({ line: group.line, message: `„${group.key}“ hat mehr als 3 Optionen.` });
      group.invalid = true;
      continue;
    }
    if (group.variants.length > 1 && group.options.length === 0) {
      errors.push({
        line: group.line,
        message: `„${group.key}“ hat mehrere Zeilen, aber keine Optionen (z. B. Größe) – Gruppe oder Optionsspalten zuordnen.`,
      });
      group.invalid = true;
      continue;
    }
    const seen = new Map<string, number>();
    for (const v of group.variants) {
      const missing = group.options.find((o) => !v.optionValues[o.name]);
      if (missing) {
        errors.push({ line: v.line, message: `Wert für „${missing.name}“ fehlt.` });
        group.invalid = true;
      }
      const combo = group.options.map((o) => v.optionValues[o.name] ?? "").join(" / ");
      if (seen.has(combo)) {
        errors.push({
          line: v.line,
          message: `Kombination „${combo}“ steht schon in Zeile ${seen.get(combo)}.`,
        });
        group.invalid = true;
      }
      seen.set(combo, v.line);
    }
  }

  const valid = [...groups.values()]
    .filter((g) => !g.invalid)
    .map(({ invalid: _, slotNames: __, ...g }) => g);
  errors.sort((a, b) => a.line - b.line);
  return { groups: valid, errors, validRows: valid.reduce((n, g) => n + g.variants.length, 0) };
}
