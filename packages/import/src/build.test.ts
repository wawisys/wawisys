import { describe, expect, it } from "vitest";
import { buildGroups, parseTaxRate, parseWeight } from "./build.js";
import { suggestMapping } from "./fields.js";
import { parseTable } from "./parse.js";

const csv = (text: string) => parseTable(Buffer.from(text, "utf-8"), "test.csv");

describe("parseTable", () => {
  it("erkennt Semikolon, BOM und Anführungszeichen", async () => {
    const t = await csv('\uFEFFTitel;Preis\n"Shirt; blau";19,99\n\n');
    expect(t).toEqual({ headers: ["Titel", "Preis"], rows: [["Shirt; blau", "19,99"]] });
  });

  it("liest Windows-1252 (Excel) mit Umlauten", async () => {
    const latin1 = Buffer.from([0x47, 0x72, 0xf6, 0xdf, 0x65, 0x0a, 0x4d]); // „Größe\nM“
    const t = await parseTable(latin1, "x.csv");
    expect(t.headers).toEqual(["Größe"]);
  });

  it("lehnt leere Dateien und andere Formate ab", async () => {
    await expect(csv("Titel;Preis\n")).rejects.toThrow(/keine Datenzeilen/);
    await expect(parseTable(Buffer.from("x"), "bild.png")).rejects.toThrow(/CSV/);
  });
});

describe("suggestMapping", () => {
  it("erkennt Shopify-Exporte", () => {
    const headers = [
      "Handle",
      "Title",
      "Body (HTML)",
      "Option1 Name",
      "Option1 Value",
      "Variant SKU",
      "Variant Price",
      "Variant Barcode",
      "Variant Inventory Qty",
    ];
    expect(suggestMapping(headers)).toEqual({
      group: 0,
      title: 1,
      description: 2,
      option1Name: 3,
      option1Value: 4,
      sku: 5,
      price: 6,
      ean: 7,
      stock: 8,
    });
  });

  it("erkennt deutsche Tabellen mit Größe/Farbe als Optionen", () => {
    expect(
      suggestMapping([
        "Artikelname",
        "Artikelnummer",
        "Größe",
        "Farbe",
        "VK brutto",
        "Lagerbestand",
      ]),
    ).toEqual({
      title: 0,
      sku: 1,
      option1Value: 2,
      option2Value: 3,
      price: 4,
      stock: 5,
    });
  });
});

describe("Lagerplatz (M1)", () => {
  it("erkennt die Spalte und prüft die Länge", () => {
    const headers = ["Artikelname", "Artikelnummer", "Preis", "Lagerplatz"];
    const mapping = suggestMapping(headers);
    expect(mapping.bin).toBe(3);
    const result = buildGroups(
      headers,
      [
        ["Kaffee", "K-1", "9", "  A-03   2 "],
        ["Tee", "T-1", "5", ""],
        ["Kakao", "C-1", "4", "x".repeat(41)],
      ],
      mapping,
    );
    expect(result.groups.flatMap((g) => g.variants.map((v) => [v.sku, v.bin]))).toEqual([
      ["K-1", "A-03 2"],
      ["T-1", null],
    ]);
    expect(result.errors[0]?.message).toMatch(/Lagerplatz .* mehr als 40 Zeichen/);
  });
});

describe("buildGroups", () => {
  const headers = ["Artikelname", "Artikelnummer", "Größe", "Preis", "Bestand", "EAN"];
  const mapping = suggestMapping(headers);
  mapping.ean = 5;

  it("fasst Zeilen mit gleichem Titel zu Varianten zusammen", () => {
    const result = buildGroups(
      headers,
      [
        ["Shirt", "SH-S", "S", "19,90", "5", ""],
        ["Shirt", "SH-M", "M", "19,90", "3", "4006381333931"],
        ["Mütze", "MZ-1", "", "9", "", ""],
      ],
      mapping,
    );
    expect(result.errors).toEqual([]);
    expect(
      result.groups.map((g) => [
        g.key,
        g.options,
        g.variants.map((v) => [v.sku, v.priceGross, v.stock]),
      ]),
    ).toEqual([
      [
        "Shirt",
        [{ name: "Größe", values: ["S", "M"] }],
        [
          ["SH-S", 1990, 5],
          ["SH-M", 1990, 3],
        ],
      ],
      ["Mütze", [], [["MZ-1", 900, null]]],
    ]);
  });

  it("Fehler machen nur ihre Gruppe ungültig", () => {
    const result = buildGroups(
      headers,
      [
        ["Shirt", "SH-S", "S", "abc", "", ""],
        ["Shirt", "SH-M", "M", "19,90", "", ""],
        ["Hose", "HO-1", "", "39", "-1", "123"],
        ["Mütze", "MZ-1", "", "9", "", ""],
        ["Schal", "MZ-1", "", "9", "", ""],
      ],
      mapping,
    );
    expect(result.groups.map((g) => g.key)).toEqual(["Mütze"]);
    expect(result.errors.map((e) => e.line)).toEqual([2, 4, 4, 6]);
    expect(result.errors[0]?.message).toMatch(/Preis „abc“/);
    expect(result.errors.at(-1)?.message).toMatch(/steht schon in Zeile 5/);
  });

  it("Shopify: Gruppe per Handle, Titel und Optionsname nur in der ersten Zeile, „Default Title“", () => {
    const h = ["Handle", "Title", "Option1 Name", "Option1 Value", "Variant SKU", "Variant Price"];
    const result = buildGroups(
      h,
      [
        ["shirt", "Merino-Shirt", "Size", "S", "A1", "49.90"],
        ["shirt", "", "", "M", "A2", "49.90"],
        ["muetze", "Mütze", "Title", "Default Title", "B1", "19.00"],
      ],
      suggestMapping(h),
    );
    expect(result.errors).toEqual([]);
    expect(result.groups.map((g) => [g.key, g.title, g.options])).toEqual([
      ["shirt", "Merino-Shirt", [{ name: "Size", values: ["S", "M"] }]],
      ["muetze", "Mütze", []],
    ]);
  });

  it("verlangt SKU-Zuordnung und Werte für alle Optionen", () => {
    expect(buildGroups(["Titel"], [["x"]], { title: 0 }).errors[0]?.message).toMatch(/SKU/);
  });
});

describe("parseTaxRate", () => {
  it.each([
    ["19", 19],
    ["7 %", 7],
    ["0,19", 19],
    ["0.07", 7],
    ["0", 0],
    ["", null],
    ["16", "invalid"],
  ])("%s → %s", (input, out) => {
    expect(parseTaxRate(input)).toBe(out);
  });
});

describe("Gewicht (P1)", () => {
  it("liest Gramm und Kilogramm", () => {
    expect(parseWeight("250", "")).toBe(250);
    expect(parseWeight("", "0,5")).toBe(500);
    expect(parseWeight("", "1.25")).toBe(1250);
    expect(parseWeight("", "")).toBeNull();
    expect(parseWeight("schwer", "")).toBe("invalid");
    expect(parseWeight("", "-1")).toBe("invalid");
  });

  it("erkennt Shopify- und WooCommerce-Spalten und übernimmt das Gewicht", () => {
    expect(suggestMapping(["Variant SKU", "Variant Grams"])).toMatchObject({ sku: 0, weight: 1 });
    expect(suggestMapping(["SKU", "Weight (kg)"])).toMatchObject({ sku: 0, weightKg: 1 });
    const built = buildGroups(
      ["Titel", "SKU", "Preis", "Weight (kg)"],
      [["Salz", "S-1", "4,90", "0,25"]],
      { title: 0, sku: 1, price: 2, weightKg: 3 },
    );
    expect(built.groups[0]!.variants[0]!.weight).toBe(250);
  });
});
