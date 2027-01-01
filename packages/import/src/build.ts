import { isValidProductSlug, PRODUCT_SLUG_RULE } from "@wawisys/db/slug";
import {
  isValidEan,
  parsePrice,
  parseVariantContent,
  type OptionValues,
  type ProductOption,
  type VariantContent,
} from "@wawisys/db/catalog";
import { normalizeBatchNumber, parseBestBefore } from "@wawisys/db/batches";
import { parseTiers } from "@wawisys/db/groups";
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
  /** Inhalt für den Grundpreis (KI Automat Sprint 1); fehlt/null = bleibt beim Aktualisieren */
  content?: VariantContent | null;
  /** Feste Staffelpreise für alle Kunden (C16); fehlt = unverändert, [] = entfernen */
  tiers?: { minQuantity: number; priceGross: number }[] | undefined;
  /** Einkaufsdaten beim Lieferanten (K5); fehlt = keine Änderung. Leere Felder = alter Wert */
  supplier?: ImportSupplier | null;
  /**
   * Chargen im Standard-Lager (M4): je Zeile eine, Bestand als Zielwert der Charge. Mit Chargen
   * ist `stock` null (der Bestand ohne Charge bleibt unberührt).
   */
  batches?: ImportBatch[];
}

export interface ImportBatch {
  line: number;
  number: string;
  /** JJJJ-MM-TT oder null (ohne MHD) */
  bestBefore: string | null;
  stock: number;
}

export interface ImportSupplier {
  name: string;
  supplierSku: string | null;
  /** EK netto in Cent */
  purchasePrice: number | null;
  minQuantity: number | null;
  preferred: boolean | null;
}

export interface ImportGroup {
  key: string;
  /** Gewünschte Adresse. Ohne slugExact nur beim Anlegen (Shopify-Handle, bei Bedarf mit Nummer) */
  slug?: string | null;
  /** Vom Händler vorgegeben: gilt auch für vorhandene Artikel, vergeben = Fehler */
  slugExact?: boolean;
  /** Erste Zeile der Gruppe, für Fehlermeldungen */
  line: number;
  title: string | null;
  description: string | null;
  /** Marke, SEO-Titel, Meta-Beschreibung und Hauptkeyword; fehlt = unverändert, leer = entfernen */
  brand?: string | undefined;
  /** Herstellernummern, Gerätemodelle, Suchwörter; fehlt = unverändert, leer = entfernen */
  partNumbers?: string[] | undefined;
  fitsModels?: string[] | undefined;
  searchKeywords?: string | undefined;
  seoTitle?: string | undefined;
  seoDescription?: string | undefined;
  seoKeyword?: string | undefined;
  /** Staffel in Prozent für alle Kunden (C14, C16); fehlt = unverändert, [] = entfernen */
  tiers?: { minQuantity: number; percent: number }[] | undefined;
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

/** EK netto: wie ein Preis, dazu bis zu 4 Nachkommastellen („0,4535“), auf Cent gerundet */
export function parsePurchasePrice(text: string): number | null {
  const plain = parsePrice(text);
  if (plain !== null) return plain;
  const m = /^(\d+)[,.](\d{3,4})$/.exec(text.trim().replace(/\s|€/g, ""));
  if (!m) return null;
  return Math.round(Number(`${m[1]}.${m[2]}`) * 100);
}

/** Charge, MHD und Bestand einer Zeile (M4); null = keine Charge in dieser Zeile */
function parseBatch(
  cell: (row: string[], field: keyof Mapping) => string,
  row: string[],
  line: number,
  fail: (message: string) => void,
  /** Ungültigen Bestand melden (in normalen Zeilen meldet ihn schon die Bestandsprüfung) */
  reportInvalidStock: boolean,
): ImportBatch | null {
  const raw = cell(row, "batch");
  const mhdText = cell(row, "bestBefore");
  if (!raw) {
    if (mhdText) fail("MHD ohne Charge – bitte die Chargennummer angeben.");
    return null;
  }
  const number = normalizeBatchNumber(raw);
  if (!number) {
    fail(`Charge „${raw}“ hat mehr als 40 Zeichen.`);
    return null;
  }
  const bestBefore = parseBestBefore(mhdText);
  if (bestBefore === "invalid") fail(`MHD „${mhdText}“ ist kein gültiges Datum.`);
  const stockText = cell(row, "stock");
  const stock = parseCount(stockText);
  if (stock === null) fail(`Bestand für Charge „${number}“ fehlt.`);
  else if (stock === "invalid" && reportInvalidStock)
    fail(`Bestand „${stockText}“ ist keine ganze Zahl ≥ 0.`);
  return {
    line,
    number,
    bestBefore: bestBefore === "invalid" ? null : bestBefore,
    stock: typeof stock === "number" ? stock : 0,
  };
}

/** Lieferanten-Spalten einer Zeile (K5); ohne Lieferant, aber mit Einkaufsdaten: Fehler */
function parseSupplier(
  cell: (row: string[], field: keyof Mapping) => string,
  row: string[],
  fail: (message: string) => void,
): ImportSupplier | null {
  const name = cell(row, "supplier").replace(/\s+/g, " ");
  const supplierSku = cell(row, "supplierSku");
  const priceText = cell(row, "purchasePrice");
  const minText = cell(row, "supplierMinQuantity");
  const preferredText = cell(row, "preferredSupplier");
  if (!name) {
    if (supplierSku || priceText || minText || preferredText)
      fail("Einkaufsdaten ohne Lieferant – bitte den Lieferanten angeben.");
    return null;
  }
  if (name.length > 200) fail("Der Name des Lieferanten hat mehr als 200 Zeichen.");
  if (supplierSku.length > 64) fail("Die Lieferanten-Art.-Nr. hat mehr als 64 Zeichen.");
  const purchasePrice = priceText ? parsePurchasePrice(priceText) : null;
  if (priceText && (purchasePrice === null || purchasePrice > 10_000_000))
    fail(`EK „${priceText}“ ist ungültig.`);
  const min = parseCount(minText);
  if (min === "invalid" || min === 0 || (typeof min === "number" && min > 100_000))
    fail(`Mindestbestellmenge „${minText}“ – erlaubt sind ganze Zahlen von 1 bis 100.000.`);
  const preferred = parseBool(preferredText);
  if (preferred === "invalid")
    fail(`„${preferredText}“ ist kein Ja/Nein-Wert für „Hauptlieferant“.`);
  return {
    name,
    supplierSku: supplierSku || null,
    purchasePrice,
    minQuantity: typeof min === "number" ? min : null,
    preferred: typeof preferred === "boolean" ? preferred : null,
  };
}

/** Lieferanten der Datei (eindeutig, ohne Groß-/Kleinschreibung) – für die Vorschau */
export function importSupplierNames(groups: ImportGroup[]): string[] {
  const names = new Map<string, string>();
  for (const g of groups)
    for (const v of g.variants)
      if (v.supplier && !names.has(v.supplier.name.toLowerCase()))
        names.set(v.supplier.name.toLowerCase(), v.supplier.name);
  return [...names.values()];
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
  const slugLines = new Map<string, number>();
  const withBatches = new Map<
    string,
    { variant: ImportVariant; group: ImportGroup & { invalid: boolean } }
  >();
  const optionSlots = [1, 2, 3] as const;

  rows.forEach((row, index) => {
    const line = index + 2;
    const fail = (message: string) => errors.push({ line, message });

    // Weitere Charge einer SKU aus einer früheren Zeile (M4): nur Charge, MHD und Bestand zählen
    const repeated = withBatches.get(cell(row, "sku").toLowerCase());
    if (repeated && cell(row, "batch")) {
      const before = errors.length;
      const batch = parseBatch(cell, row, line, fail, true);
      const same = batch
        ? repeated.variant.batches!.find(
            (b) => b.number.toLowerCase() === batch.number.toLowerCase(),
          )
        : undefined;
      if (same) fail(`Charge „${batch!.number}“ steht für diese SKU schon in Zeile ${same.line}.`);
      if (errors.length > before || !batch) repeated.group.invalid = true;
      else repeated.variant.batches!.push(batch);
      return;
    }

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
    // Adresse im Shop: nur der Name oder der ganze Pfad („/produkt/messer“)
    const slug = cell(row, "slug").replace(/^\/?produkt\//, "");
    if (slug && !isValidProductSlug(slug))
      fail(`Adresse „${slug}“ ist ungültig. ${PRODUCT_SLUG_RULE}`);
    else if (slug && group.slug && group.slug !== slug)
      fail(`„${key}“ hat zwei Adressen: „${group.slug}“ und „${slug}“.`);
    else if (slug) {
      const line = slugLines.get(slug);
      if (line !== undefined && !group.slug)
        fail(`Adresse „${slug}“ steht schon in Zeile ${line}.`);
      else {
        group.slug = slug;
        group.slugExact = true;
        if (line === undefined) slugLines.set(slug, index + 2);
      }
    }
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
    const supplier = parseSupplier(cell, row, fail);
    const batch = parseBatch(cell, row, line, fail, false);
    const weight = parseWeight(cell(row, "weight"), cell(row, "weightKg"));
    if (weight === "invalid")
      fail(`Gewicht „${cell(row, "weight") || cell(row, "weightKg")}“ ist keine gültige Zahl.`);

    const contentText = cell(row, "content");
    const content = parseVariantContent(contentText);
    if (content === "invalid")
      fail(`Inhalt „${contentText}“ – bitte wie 250 g, 0,75 l oder 1 kg angeben.`);

    // Staffelpreise (C16): feste Preise gelten für die Variante, Prozente für den ganzen Artikel
    const tiers = parseTiers(cell(row, "tiers"));
    if (typeof tiers === "string") fail(tiers);
    else if (tiers) {
      group.tiers ??= [];
      for (const t of tiers) {
        if (!("percent" in t)) continue;
        const known = group.tiers.find((g) => g.minQuantity === t.minQuantity);
        if (!known) group.tiers.push(t);
        else if (known.percent !== t.percent)
          fail(
            `Staffel ab ${t.minQuantity} Stück: ${t.percent} %, in einer früheren Zeile ${known.percent} %. Prozente gelten für alle Varianten.`,
          );
      }
    }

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
    const variant: ImportVariant = {
      line,
      sku,
      ean: eanText || null,
      priceGross,
      taxRate: tax as number | null,
      optionValues,
      stock: batch ? null : (stock as number | null),
      minStock: minStock as number | null,
      bin: bin || null,
      weight: weight as number | null,
      content: content === "invalid" ? null : content,
      tiers: Array.isArray(tiers)
        ? tiers.filter((t): t is { minQuantity: number; priceGross: number } => "priceGross" in t)
        : undefined,
      supplier,
      batches: batch ? [batch] : undefined,
    };
    group.variants.push(variant);
    if (batch) withBatches.set(sku.toLowerCase(), { variant, group });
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
