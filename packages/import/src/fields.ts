/*
 * Zielfelder des Artikel-Imports und Vorschläge für die Spalten-Zuordnung. Ohne Abhängigkeiten,
 * damit das Formular im Browser dieselbe Liste nutzt.
 */

export const IMPORT_FIELDS = {
  group: {
    label: "Gruppe (z. B. Shopify-Handle)",
    hint: "Zeilen mit gleichem Wert werden ein Artikel mit Varianten. Ohne Zuordnung gruppiert der Titel.",
  },
  title: { label: "Titel", hint: "Pflicht für neue Artikel." },
  description: { label: "Beschreibung" },
  category: { label: "Kategorie", hint: "Fehlende Kategorien werden angelegt." },
  active: { label: "Aktiv", hint: "ja/nein, 1/0, active/draft" },
  slug: {
    label: "Adresse im Shop",
    hint: "Teil hinter /produkt/, z. B. messer-gardena-sileno. Leer = aus dem Titel bzw. bleibt.",
  },
  sku: { label: "SKU / Artikelnummer", hint: "Pflicht. Gleiche SKU = Variante wird aktualisiert." },
  ean: { label: "EAN / GTIN" },
  price: { label: "Preis brutto", hint: "Pflicht für neue Varianten." },
  taxRate: { label: "Steuersatz", hint: "19, 7 oder 0 (Standard 19)" },
  option1Name: { label: "Option 1 – Name" },
  option1Value: {
    label: "Option 1 – Wert",
    hint: "Ohne Namensspalte gilt der Spaltenname, z. B. „Größe“.",
  },
  option2Name: { label: "Option 2 – Name" },
  option2Value: { label: "Option 2 – Wert" },
  option3Name: { label: "Option 3 – Name" },
  option3Value: { label: "Option 3 – Wert" },
  stock: { label: "Bestand", hint: "Wird als Korrektur ins Lagerjournal gebucht." },
  minStock: { label: "Mindestbestand" },
  bin: { label: "Lagerplatz", hint: "Im Standard-Lager, z. B. A-03-2 (höchstens 40 Zeichen)." },
  weight: { label: "Gewicht (g)", hint: "Versandgewicht in Gramm, z. B. Shopify „Variant Grams“." },
  weightKg: { label: "Gewicht (kg)", hint: "Wird in Gramm umgerechnet, z. B. WooCommerce." },
  content: {
    label: "Inhalt",
    hint: "Für den Grundpreis, z. B. 250 g, 0,75 l oder 1 kg.",
  },
  tiers: {
    label: "Staffelpreise",
    hint: "Für alle Kunden, z. B. „10: 8,50; 50: 7,90“ (Preis je Stück) oder „10: 5 %“. Ersetzt die bisherigen; „keine“ entfernt sie.",
  },
  batch: {
    label: "Charge",
    hint: "Chargennummer. Dieselbe SKU darf je Charge eine Zeile haben; „Bestand“ gilt dann für diese Charge.",
  },
  bestBefore: {
    label: "MHD",
    hint: "Mindesthaltbarkeit der Charge, z. B. 31.12.2027 oder 12/2027.",
  },
  supplier: {
    label: "Lieferant",
    hint: "Name; fehlende Lieferanten werden angelegt (Mail und Anschrift danach im Einkauf).",
  },
  supplierSku: { label: "Lieferanten-Art.-Nr.", hint: "Artikelnummer beim Lieferanten." },
  purchasePrice: { label: "EK netto", hint: "Einkaufspreis netto je Stück, z. B. 4,50." },
  supplierMinQuantity: { label: "Mindestbestellmenge", hint: "Bzw. Packungsgröße, ab 1." },
  preferredSupplier: {
    label: "Hauptlieferant",
    hint: "ja/nein. Der einzige Lieferant eines Artikels ist immer Hauptlieferant.",
  },
} as const;

export type ImportField = keyof typeof IMPORT_FIELDS;
/** Zielfeld → Spaltenindex in der Datei */
export type Mapping = Partial<Record<ImportField, number>>;

/** Bekannte Spaltennamen (klein, ohne Sonderzeichen) aus deutschen Tabellen, Shopify, WooCommerce. */
const ALIASES: Record<ImportField, string[]> = {
  group: [
    "handle",
    "gruppe",
    "artikelgruppe",
    "parent",
    "parentsku",
    "übergeordneteartikelnummer",
    "elternartikel",
  ],
  title: [
    "title",
    "titel",
    "name",
    "artikelname",
    "produktname",
    "bezeichnung",
    "productname",
    "artikelbezeichnung",
  ],
  description: [
    "bodyhtml",
    "body",
    "beschreibung",
    "description",
    "langtext",
    "artikelbeschreibung",
  ],
  category: [
    "kategorie",
    "category",
    "categories",
    "kategorien",
    "productcategory",
    "type",
    "warengruppe",
  ],
  active: ["aktiv", "active", "status", "published", "veröffentlicht"],
  slug: ["slug", "urlslug", "adresseimshop", "shopadresse", "produktadresse"],
  sku: ["sku", "variantsku", "artikelnummer", "artnr", "artikelnr", "itemnumber", "bestellnummer"],
  ean: ["ean", "gtin", "barcode", "variantbarcode", "ean13", "gtinupcean"],
  price: [
    "preis",
    "price",
    "variantprice",
    "regularprice",
    "vk",
    "verkaufspreis",
    "preisbrutto",
    "bruttopreis",
    "vkbrutto",
  ],
  taxRate: ["steuersatz", "mwst", "ust", "taxrate", "mwstsatz", "ustsatz"],
  option1Name: ["option1name", "attribute1name", "merkmal1name", "option1"],
  option1Value: ["option1value", "attribute1values", "attribute1value", "merkmal1wert", "merkmal1"],
  option2Name: ["option2name", "attribute2name", "merkmal2name"],
  option2Value: ["option2value", "attribute2values", "attribute2value", "merkmal2wert", "merkmal2"],
  option3Name: ["option3name", "attribute3name", "merkmal3name"],
  option3Value: ["option3value", "attribute3values", "attribute3value", "merkmal3wert", "merkmal3"],
  stock: [
    "bestand",
    "stock",
    "variantinventoryqty",
    "lagerbestand",
    "menge",
    "quantity",
    "inventory",
    "stockquantity",
    "inventoryquantity",
  ],
  minStock: ["mindestbestand", "minstock", "meldebestand", "lowstockamount"],
  bin: [
    "lagerplatz",
    "lagerort",
    "stellplatz",
    "regalplatz",
    "bin",
    "binlocation",
    "storagelocation",
  ],
  weight: [
    "variantgrams",
    "gewichtg",
    "gewichtingramm",
    "weightg",
    "grams",
    "gramm",
    "gewicht",
    "weight",
  ],
  weightKg: ["weightkg", "gewichtkg", "gewichtinkg"],
  content: [
    "inhalt",
    "fuellmenge",
    "füllmenge",
    "nettofuellmenge",
    "nettofüllmenge",
    "grundpreisinhalt",
  ],
  tiers: [
    "staffelpreise",
    "staffelpreis",
    "staffel",
    "mengenstaffel",
    "mengenpreise",
    "tierprices",
    "tieredpricing",
  ],
  batch: [
    "charge",
    "chargennummer",
    "chargennr",
    "losnummer",
    "los",
    "lot",
    "lotnumber",
    "batch",
    "batchnumber",
  ],
  bestBefore: [
    "mhd",
    "mindesthaltbarkeit",
    "mindesthaltbarkeitsdatum",
    "haltbarbis",
    "bestbefore",
    "bestbeforedate",
    "expirydate",
    "expirationdate",
    "ablaufdatum",
  ],
  supplier: [
    "lieferant",
    "lieferantenname",
    "lieferantname",
    "supplier",
    "suppliername",
    "kreditor",
    "kreditorname",
  ],
  supplierSku: [
    "lieferantenartikelnummer",
    "lieferantenartnr",
    "lieferantenartikelnr",
    "artikelnummerlieferant",
    "bestellnummerlieferant",
    "lieferantenbestellnummer",
    "suppliersku",
    "supplierproductnumber",
  ],
  purchasePrice: [
    "ek",
    "eknetto",
    "ekpreis",
    "einkaufspreis",
    "einkaufspreisnetto",
    "purchaseprice",
    "netpurchaseprice",
    "costprice",
  ],
  supplierMinQuantity: [
    "mindestbestellmenge",
    "mindestmenge",
    "vpe",
    "verpackungseinheit",
    "moq",
    "minorderquantity",
    "minimumorderquantity",
  ],
  preferredSupplier: [
    "hauptlieferant",
    "standardlieferant",
    "preferredsupplier",
    "defaultsupplier",
  ],
};

/** Typische Optionsspalten ohne Namensspalte (deutsche Tabellen): Größe, Farbe, … */
const OPTION_HEADERS = [
  "größe",
  "groesse",
  "grösse",
  "size",
  "farbe",
  "color",
  "colour",
  "material",
  "variante",
];

export function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9äöüß]/g, "");
}

/** Zuordnung vorschlagen; jede Spalte höchstens einmal. */
export function suggestMapping(headers: string[]): Mapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: Mapping = {};
  for (const [field, aliases] of Object.entries(ALIASES) as [ImportField, string[]][]) {
    const index = normalized.findIndex((h, i) => !used.has(i) && aliases.includes(h));
    if (index >= 0) {
      mapping[field] = index;
      used.add(index);
    }
  }
  // Spalten wie „Größe“ oder „Farbe“ als Optionswerte (Name = Spaltenname)
  const optionSlots = ["option1Value", "option2Value", "option3Value"] as const;
  for (const [i, h] of normalized.entries()) {
    if (used.has(i) || !OPTION_HEADERS.includes(h)) continue;
    const slot = optionSlots.find((s) => mapping[s] === undefined);
    if (!slot) break;
    mapping[slot] = i;
    used.add(i);
  }
  return mapping;
}
