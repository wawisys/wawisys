import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { PackingOrder, PackingSender } from "@wawisys/db";
import { pdfText } from "../../e2e/pdf-text";
import { renderDeliveryNotes, renderPickList } from "./packing-pdf";

const sender: PackingSender = {
  name: "Grillhaus GmbH",
  street: "Werkstr. 5",
  postalCode: "20095",
  city: "Hamburg",
  country: "DE",
  email: "shop@grillhaus.test",
  phone: null,
};

const order = (number: number, extra: Partial<PackingOrder> = {}): PackingOrder => ({
  id: `00000000-0000-4000-8000-00000000${number}`,
  number,
  createdAt: new Date("2026-12-20T10:00:00Z"),
  shippedAt: null,
  test: false,
  shippingAddress: {
    name: "Erika Mustermann",
    street: "Hauptstr. 1",
    postalCode: "1010",
    city: "Wien",
    country: "AT",
  },
  carrier: null,
  trackingNumber: null,
  giftInfo: null,
  partial: null,
  lines: [
    {
      variantId: "set",
      sku: "SET-1",
      title: "Grillset",
      label: "1 × Grillzange, 2 × Grillgewürz",
      quantity: 2,
      bin: null,
      contents: [
        { variantId: "zange", sku: "ZANGE-1", title: "Grillzange", quantity: 2, bin: "B-02" },
        { variantId: "gewuerz", sku: "GEW-1", title: "Grillgewürz", quantity: 4, bin: "A-10" },
      ],
    },
    {
      variantId: "schuerze",
      sku: "SCH-1",
      title: "Grillschürze",
      label: "Größe L",
      quantity: 1,
      bin: null,
      batches: [{ number: "L7", bestBefore: "2027-03-31", quantity: 1 }],
      contents: null,
    },
  ],
  ...extra,
});

describe("Lieferschein", () => {
  it("ohne Preise, mit Set-Inhalt, Anschrift und Teilezahl", async () => {
    const pdf = await renderDeliveryNotes(sender, [order(1001)], new Date("2026-12-22T09:00:00Z"));
    const text = await pdfText(pdf);
    expect(text).toContain("Charge L7, MHD 31.03.2027");
    expect(text).toContain("Lieferschein");
    expect(text).toContain("Erika Mustermann");
    expect(text).toContain("Österreich");
    expect(text).toContain("1001");
    expect(text).toContain("22.12.2026");
    expect(text).toContain("Grillschürze (Größe L)");
    // Set: Titel ohne den Inhalt als Label, der Inhalt einzeln darunter
    expect(text).not.toContain("Grillset (");
    expect(text).toContain("2 × Grillzange");
    expect(text).toContain("4 × Grillgewürz");
    expect(text).toContain("7 Teile");
    expect(text).toContain("shop@grillhaus.test");
    expect(text).not.toMatch(/€|EUR/);
  });

  it("Geschenk mit Gruß, Sendung und Testhinweis; mehrere Bestellungen je eigene Seite", async () => {
    const gift = order(1002, {
      test: true,
      carrier: "dhl",
      trackingNumber: "00340434161094042557",
      shippedAt: new Date("2026-12-21T12:00:00Z"),
      giftInfo: { recipientEmail: null, from: "Oma Inge", message: "Alles Gute!\nBis bald" },
    });
    const pdf = await renderDeliveryNotes(sender, [order(1001), gift]);
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(2);
    const text = await pdfText(pdf);
    expect(text).toContain("Ein Geschenk von Oma Inge");
    expect(text).toContain("Alles Gute!");
    expect(text).toContain("Bis bald");
    expect(text).toContain("00340434161094042557");
    expect(text).toContain("21.12.2026");
    expect(text).toContain("TESTBESTELLUNG");
  });

  it("Teillieferung: Nummer der Sendung und was noch folgt", async () => {
    const pdf = await renderDeliveryNotes(sender, [
      order(1004, {
        partial: {
          shipment: 2,
          remaining: [
            { title: "Grillschürze (Größe L)", quantity: 1 },
            { title: "Kohle", quantity: 3 },
          ],
        },
      }),
    ]);
    const text = await pdfText(pdf);
    expect(text).toContain("Lieferschein – Teillieferung 2");
    expect(text).toContain("Folgt noch in einer weiteren Sendung: 1 × Grillschürze (Größe L), 3 ×");
    const last = await pdfText(
      await renderDeliveryNotes(sender, [order(1005, { partial: { shipment: 3, remaining: [] } })]),
    );
    expect(last).toContain("Mit dieser Sendung ist deine Bestellung vollständig.");
  });

  it("viele Positionen laufen auf Folgeseiten weiter", async () => {
    const many = order(1003, {
      lines: Array.from({ length: 60 }, (_, i) => ({
        variantId: `v${i}`,
        sku: `SKU-${i}`,
        title: `Artikel ${i}`,
        label: "",
        quantity: 1,
        bin: null,
        contents: null,
      })),
    });
    const pdf = await renderDeliveryNotes(sender, [many]);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(1);
    const text = await pdfText(pdf);
    expect(text).toContain("Fortsetzung");
    expect(text).toContain("60 Teile");
  });
});

describe("Packliste", () => {
  it("summiert über die Bestellungen und nennt sie; Geschenke sind markiert", async () => {
    const pdf = await renderPickList(
      sender,
      [order(1001), order(1002, { giftInfo: { recipientEmail: null, from: "Oma", message: "" } })],
      new Date("2026-12-22T09:30:00Z"),
    );
    const text = await pdfText(pdf);
    expect(text).toContain("Packliste");
    expect(text).toContain("22.12.2026, 10:30 Uhr");
    expect(text).toContain("2 Bestellungen · 14 Teile");
    // Gewürz: 4 je Bestellung → 8; Zange 4; Schürze 2
    // Mit Lagerplätzen (M1) eine eigene Spalte, sortiert nach Platz: A-10 vor B-02, ohne Platz zuletzt
    expect(text).toContain("Lagerplatz");
    expect(text).toMatch(/8\s+A-10\s+GEW-1\s+Grillgewürz\s+1001 \(4\), 1002 \(4\)/);
    expect(text).toMatch(/4\s+B-02\s+ZANGE-1/);
    expect(text).toMatch(/2\s+–\s+SCH-1\s+Grillschürze \(Größe L\)/);
    expect(text.indexOf("GEW-1")).toBeLessThan(text.indexOf("ZANGE-1"));
    expect(text.indexOf("ZANGE-1")).toBeLessThan(text.indexOf("SCH-1"));
    // Charge mit MHD (M2) unter dem Artikel, Mengen summiert
    expect(text).toContain("Charge L7, MHD 31.03.2027");
    expect(text).toContain("Geschenk: keine Rechnung ins Paket");
    expect(text).not.toMatch(/€|EUR/);
  });
});
