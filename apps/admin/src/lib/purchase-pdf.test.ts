import { describe, expect, it } from "vitest";
import type { PackingSender, StockValueReport } from "@wawisys/db";
import { pdfText } from "../../e2e/pdf-text";
import { purchaseFileName, renderPurchaseOrder, type PurchaseForPdf } from "./purchase-pdf";
import { stockValueCsv, stockValueDay, stockValuePdf } from "./stock-value";

const sender: PackingSender = {
  name: "Grillhaus GmbH",
  street: "Werkstr. 5",
  postalCode: "20095",
  city: "Hamburg",
  country: "DE",
  email: "shop@grillhaus.test",
  phone: null,
};

const order: PurchaseForPdf = {
  number: 1004,
  date: new Date("2026-12-20T10:00:00Z"),
  expectedAt: "2027-01-04",
  note: "Bitte auf Palette liefern.",
  showPrices: true,
  supplier: {
    name: "Großhandel Glut",
    contactName: "Frau Kohle",
    customerNumber: "K-77",
    street: "Feuerweg 1",
    postalCode: "1010",
    city: "Wien",
    country: "AT",
  },
  deliverTo: {
    name: "Grillhaus GmbH",
    street: "Lager 9",
    postalCode: "20097",
    city: "Hamburg",
    country: "DE",
  },
  lines: [
    {
      sku: "ZANGE-1",
      supplierSku: "GZ-100",
      title: "Grillzange Edelstahl",
      quantity: 10,
      price: 450,
    },
    { sku: "KOHLE-5", supplierSku: "", title: "Holzkohle 5 kg", quantity: 4, price: null },
  ],
};

describe("Bestell-PDF", () => {
  it("zeigt Lieferant, Lieferanschrift, Positionen und Preise", async () => {
    const text = await pdfText(await renderPurchaseOrder(sender, order));
    for (const part of [
      "Bestellung",
      "EK-1004",
      "Großhandel Glut",
      "z. Hd. Frau Kohle",
      "1010 Wien",
      "Österreich",
      "K-77",
      "04.01.2027",
      "Bitte liefern an: Grillhaus GmbH, Lager 9, 20097 Hamburg",
      "GZ-100",
      "Unsere Art.-Nr. ZANGE-1",
      "Holzkohle 5 kg",
      "4,50",
      "45,00",
      "Gesamt netto",
      "Für eine Position ohne Preis gilt Ihre aktuelle Preisliste.",
      "Bitte auf Palette liefern.",
      "Bitte bestätigen Sie uns die Bestellung und den Liefertermin.",
    ])
      expect(text).toContain(part);
    expect(purchaseFileName(1004)).toBe("Bestellung-EK-1004.pdf");
  });

  it("ohne Preise, wenn die Bestellung sie nicht zeigen soll", async () => {
    const text = await pdfText(await renderPurchaseOrder(sender, { ...order, showPrices: false }));
    expect(text).toContain("Grillzange Edelstahl");
    expect(text).not.toContain("4,50");
    expect(text).not.toContain("Gesamt netto");
    expect(text).not.toContain("Preisliste");
  });

  it("bricht lange Bestellungen auf mehrere Seiten um", async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({
      sku: `A-${i}`,
      supplierSku: `L-${i}`,
      title: `Artikel ${i}`,
      quantity: 1,
      price: 100,
    }));
    const text = await pdfText(await renderPurchaseOrder(sender, { ...order, lines: many }));
    expect(text).toContain("Bestellung EK-1004 – Fortsetzung");
    expect(text).toContain("Artikel 59");
    expect(text).toContain("60,00");
  });
});

const report: StockValueReport = {
  day: "2026-12-31",
  rows: [
    {
      variantId: "a",
      sku: "ZANGE-1",
      title: "Grillzange",
      warehouse: "Hauptlager",
      quantity: 20,
      unitCost: 450,
      value: 9000,
      estimated: true,
    },
    {
      variantId: "b",
      sku: "=KOHLE",
      title: 'Kohle "Buche"; 5 kg',
      warehouse: "Hauptlager",
      quantity: 3,
      unitCost: null,
      value: null,
      estimated: false,
    },
  ],
  total: 9000,
  quantity: 23,
  missing: 1,
  estimated: 1,
};

describe("Lagerwert", () => {
  it("CSV mit Semikolon, deutschen Beträgen und geschützten Zellen", () => {
    const csv = stockValueCsv(report);
    expect(csv.startsWith("\uFEFFStichtag;Lager;Artikelnummer")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines[1]).toBe("31.12.2026;Hauptlager;ZANGE-1;Grillzange;20;4,50;90,00;ja");
    expect(lines[2]).toBe('31.12.2026;Hauptlager;"=KOHLE";"Kohle ""Buche""; 5 kg";3;;;');
    expect(lines[3]).toBe("31.12.2026;;;Summe;23;;90,00;");
  });

  it("PDF mit Summe und Hinweis auf fehlende Preise", async () => {
    const text = await pdfText(await stockValuePdf(sender, report));
    expect(text).toContain("Lagerwert zum 31.12.2026");
    expect(text).toContain("Grillzange");
    expect(text).toContain("90,00");
    expect(text).toContain("1 Position ohne Einkaufspreis ist nicht im Wert enthalten.");
    expect(text).toContain("1 Position mit geschätztem Einkaufspreis (*).");
    expect(text).toContain("* 4,50");
  });

  it("Stichtag: gültig, nicht in der Zukunft", () => {
    expect(stockValueDay("2025-12-31")).toEqual({ day: "2025-12-31", error: null });
    expect(stockValueDay("2025-02-30").error).toMatch(/gültiges Datum/);
    expect(stockValueDay("2999-01-01").error).toMatch(/Zukunft/);
    expect(stockValueDay(undefined).error).toBeNull();
  });
});
