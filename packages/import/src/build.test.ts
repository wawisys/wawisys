import { describe, expect, it } from "vitest";
import {
  buildGroups,
  importSupplierNames,
  parsePurchasePrice,
  parseTaxRate,
  parseWeight,
} from "./build.js";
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

describe("Lieferanten-Spalten (K5)", () => {
  it("erkennt die Spalten und liest EK, Mindestmenge und Hauptlieferant", () => {
    const headers = [
      "Artikelname",
      "Artikelnummer",
      "Preis",
      "Lieferant",
      "Lieferanten-Artikelnummer",
      "EK netto",
      "VPE",
      "Hauptlieferant",
    ];
    const mapping = suggestMapping(headers);
    expect([
      mapping.supplier,
      mapping.supplierSku,
      mapping.purchasePrice,
      mapping.supplierMinQuantity,
      mapping.preferredSupplier,
    ]).toEqual([3, 4, 5, 6, 7]);
    const result = buildGroups(
      headers,
      [
        ["Kaffee", "K-1", "9", " Röst  GmbH ", "R-77", "4,5", "6", "ja"],
        ["Tee", "T-1", "5", "röst gmbh", "", "", "", ""],
        ["Kakao", "C-1", "4", "", "", "2,00", "", ""],
        ["Zucker", "Z-1", "2", "Süß AG", "", "zwei", "0", "vielleicht"],
        ["Salz", "S-1", "1", "", "", "", "", ""],
      ],
      mapping,
    );
    const variants = result.groups.flatMap((g) => g.variants);
    expect(variants.map((v) => [v.sku, v.supplier])).toEqual([
      [
        "K-1",
        {
          name: "Röst GmbH",
          supplierSku: "R-77",
          purchasePrice: 450,
          minQuantity: 6,
          preferred: true,
        },
      ],
      [
        "T-1",
        {
          name: "röst gmbh",
          supplierSku: null,
          purchasePrice: null,
          minQuantity: null,
          preferred: null,
        },
      ],
      ["S-1", null],
    ]);
    expect(importSupplierNames(result.groups)).toEqual(["Röst GmbH"]);
    expect(result.errors.map((e) => [e.line, e.message])).toEqual([
      [4, "Einkaufsdaten ohne Lieferant – bitte den Lieferanten angeben."],
      [5, "EK „zwei“ ist ungültig."],
      [5, "Mindestbestellmenge „0“ – erlaubt sind ganze Zahlen von 1 bis 100.000."],
      [5, "„vielleicht“ ist kein Ja/Nein-Wert für „Hauptlieferant“."],
    ]);
  });

  it("EK mit bis zu vier Nachkommastellen wird auf Cent gerundet", () => {
    expect(parsePurchasePrice("0,4535")).toBe(45);
    expect(parsePurchasePrice("1.234,50")).toBe(123450);
    expect(parsePurchasePrice("0,125")).toBe(13);
    expect(parsePurchasePrice("0")).toBe(0);
    expect(parsePurchasePrice("1,23456")).toBeNull();
  });
});

describe("Chargen (M4)", () => {
  const headers = ["Artikelname", "Artikelnummer", "Preis", "Charge", "MHD", "Bestand"];
  const mapping = suggestMapping(headers);

  it("erkennt die Spalten; dieselbe SKU je Charge eine Zeile, Bestand je Charge", () => {
    expect([mapping.batch, mapping.bestBefore, mapping.stock]).toEqual([3, 4, 5]);
    const result = buildGroups(
      headers,
      [
        ["Kaffee", "K-1", "9", "L1", "31.12.2027", "10"],
        ["Kaffee", "K-1", "", " L2 ", "12/2027", "5"],
        ["Tee", "T-1", "5", "", "", "7"],
      ],
      mapping,
    );
    expect(result.errors).toEqual([]);
    const [kaffee, tee] = result.groups.flatMap((g) => g.variants);
    expect(kaffee!.stock).toBeNull();
    expect(kaffee!.batches).toEqual([
      { line: 2, number: "L1", bestBefore: "2027-12-31", stock: 10 },
      { line: 3, number: "L2", bestBefore: "2027-12-31", stock: 5 },
    ]);
    expect([tee!.stock, tee!.batches]).toEqual([7, undefined]);
  });

  it("Fehler: doppelte Charge, MHD ohne Charge, fehlender Bestand, SKU doppelt ohne Charge", () => {
    const result = buildGroups(
      headers,
      [
        ["Kaffee", "K-1", "9", "L1", "31.12.2027", "10"],
        ["Kaffee", "K-1", "", "l1", "31.12.2027", "3"],
        ["Tee", "T-1", "5", "", "31.12.2027", "7"],
        ["Kakao", "C-1", "4", "L9", "morgen", ""],
        ["Zucker", "Z-1", "2", "", "", "1"],
        ["Zucker", "Z-1", "2", "", "", "1"],
      ],
      mapping,
    );
    expect(result.errors.map((e) => [e.line, e.message])).toEqual([
      [3, "Charge „l1“ steht für diese SKU schon in Zeile 2."],
      [4, "MHD ohne Charge – bitte die Chargennummer angeben."],
      [5, "MHD „morgen“ ist kein gültiges Datum."],
      [5, "Bestand für Charge „L9“ fehlt."],
      [7, "SKU „Z-1“ steht schon in Zeile 6."],
    ]);
    // Fehler machen ihre ganze Gruppe ungültig – auch die doppelte Charge den Kaffee
    expect(result.groups).toEqual([]);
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

describe("Inhalt für den Grundpreis (KI Automat Sprint 1)", () => {
  it("erkennt die Spalte und liest den Inhalt", () => {
    expect(suggestMapping(["SKU", "Füllmenge"])).toMatchObject({ sku: 0, content: 1 });
    const built = buildGroups(
      ["Titel", "SKU", "Preis", "Inhalt"],
      [
        ["Kekse", "K-1", "2,99", "200 g"],
        ["Saft", "S-1", "3,49", "zwei Liter"],
      ],
      { title: 0, sku: 1, price: 2, content: 3 },
    );
    expect(built.groups[0]!.variants[0]!.content).toEqual({ amount: 200_000, unit: "g" });
    expect(built.errors.map((e) => e.message).join(" ")).toMatch(/Inhalt „zwei Liter“/);
  });
});

describe("Adresse im Shop", () => {
  const headers = ["Titel", "SKU", "Farbe", "Adresse im Shop"];
  const build = (rows: string[][]) => buildGroups(headers, rows, suggestMapping(headers));

  it("nimmt Name oder Pfad, einmal je Artikel", () => {
    const { groups, errors } = build([
      ["Messer", "A", "Rot", "/produkt/messer-sileno"],
      ["Messer", "B", "Blau", ""],
      ["Rad", "C", "Rot", ""],
    ]);
    expect(errors).toEqual([]);
    expect(groups[0]).toMatchObject({ slug: "messer-sileno", slugExact: true });
    expect(groups[1]!.slug).toBeUndefined();
  });

  it("meldet ungültige, doppelte und widersprüchliche Adressen", () => {
    const { errors } = build([
      ["Messer", "A", "Rot", "Messer Sileno"],
      ["Rad", "B", "Rot", "teil"],
      ["Akku", "C", "Rot", "teil"],
      ["Rad", "D", "Blau", "teil-2"],
    ]);
    expect(errors.map((e) => e.line)).toEqual([2, 4, 5]);
  });
});

describe("Staffelpreise (C16)", () => {
  const headers = ["Titel", "SKU", "Größe", "Preis", "Staffelpreise"];
  const build = (rows: string[][]) => buildGroups(headers, rows, suggestMapping(headers));

  it("feste Preise je Variante, Prozente für den Artikel, leer = unverändert", () => {
    const { groups, errors } = build([
      ["Kaffee", "K-S", "S", "10", "10: 8,50; 50: 10 %"],
      ["Kaffee", "K-M", "M", "20", "50: 10 %"],
      ["Kaffee", "K-L", "L", "30", ""],
      ["Tee", "T-1", "", "5", ""],
      ["Kakao", "C-1", "", "5", "keine"],
    ]);
    expect(errors).toEqual([]);
    expect(groups[0]!.tiers).toEqual([{ minQuantity: 50, percent: 10 }]);
    expect(groups[0]!.variants.map((v) => v.tiers)).toEqual([
      [{ minQuantity: 10, priceGross: 850 }],
      [],
      undefined,
    ]);
    expect(groups[1]!.tiers).toBeUndefined();
    expect(groups[1]!.variants[0]!.tiers).toBeUndefined();
    expect(groups[2]!.tiers).toEqual([]);
    expect(groups[2]!.variants[0]!.tiers).toEqual([]);
  });

  it("meldet unlesbare und widersprüchliche Stufen mit Zeile", () => {
    const { errors } = build([
      ["Kaffee", "K-S", "S", "10", "ab zehn billiger"],
      ["Tee", "T-S", "S", "10", "10: 5 %"],
      ["Tee", "T-M", "M", "10", "10: 7 %"],
    ]);
    expect(errors.map((e) => e.line)).toEqual([2, 4]);
    expect(errors[1]!.message).toMatch(/Prozente gelten für alle Varianten/);
  });
});
