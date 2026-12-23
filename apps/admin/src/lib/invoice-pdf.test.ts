import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { InvoiceData } from "@wawisys/db";
import { pdfText } from "../../e2e/pdf-text";
import { pdfSafe, renderInvoicePdf } from "./invoice-pdf";

const data: InvoiceData = {
  seller: {
    name: "nordfaden GmbH",
    street: "Werkstr. 5",
    postalCode: "20095",
    city: "Hamburg",
    country: "DE",
    email: "shop@nordfaden.test",
    phone: null,
    vatId: "DE123456789",
    taxNumber: null,
    bankAccountHolder: null,
    iban: "DE89370400440532013000",
    bic: null,
  },
  buyer: {
    name: "Jörg Müßig 😀",
    street: "Hauptstr. 1",
    postalCode: "10115",
    city: "Berlin",
    country: "DE",
    email: "j@example.com",
  },
  shipTo: {
    name: "Jörg Müßig",
    street: "Hauptstr. 1",
    postalCode: "10115",
    city: "Berlin",
    country: "AT",
  },
  orderNumber: 1001,
  orderDate: "2026-10-25",
  deliveryDate: "2026-10-26",
  lines: [],
  shipping: { label: "Versand (Deutschland)", gross: 490 },
  taxGroups: [{ rate: 19, gross: 11390, tax: 1819, net: 9571 }],
  total: { gross: 11390, tax: 1819, net: 9571 },
  smallBusiness: false,
  payment: { provider: "mollie", paidAt: "2026-10-25" },
};

describe("Rechnungs-PDF", () => {
  it("ersetzt Zeichen außerhalb von WinAnsi, behält Umlaute und €", () => {
    expect(pdfSafe("Jörg Müßig 😀 – 5 €")).toBe("Jörg Müßig ? – 5 €");
  });

  it("erzeugt eine gültige PDF, bei vielen Positionen mehrseitig", async () => {
    const lines = Array.from({ length: 60 }, (_, i) => ({
      sku: `SKU-${i}`,
      title: `Merino-Pullover mit sehr langem Namen, der umbrechen muss, Nummer ${i}`,
      label: "M / Natur",
      quantity: 1,
      unitPrice: 9900,
      lineTotal: 9900,
      taxRate: 19,
    }));
    const pdf = await renderInvoicePdf({
      displayNumber: "RE-00001",
      issuedAt: new Date("2026-10-26T10:00:00Z"),
      test: false,
      data: { ...data, lines },
    });
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBeGreaterThan(1);
    expect(doc.getTitle()).toBe("Rechnung RE-00001");
  });

  it("Kleinunternehmer und Testrechnung", async () => {
    const pdf = await renderInvoicePdf({
      displayNumber: "TEST-00001",
      issuedAt: new Date("2026-10-26T10:00:00Z"),
      test: true,
      data: { ...data, smallBusiness: true, lines: data.lines },
    });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  });

  it("ist eine E-Rechnung: PDF/A-3 mit factur-x.xml (EN 16931)", async () => {
    const lines = [
      {
        sku: "P-1",
        title: "Pullover",
        label: "M",
        quantity: 1,
        unitPrice: 10900,
        lineTotal: 10900,
        taxRate: 19,
      },
    ];
    const pdf = await renderInvoicePdf({
      displayNumber: "RE-00002",
      issuedAt: new Date("2026-10-26T10:00:00Z"),
      test: false,
      data: { ...data, lines },
    });
    const doc = await PDFDocument.load(pdf, { updateMetadata: false });
    expect(doc.getProducer()).toBe("wawisys");
    const catalog = doc.catalog;
    expect(catalog.lookup(PDFName.of("AF"), PDFArray).size()).toBe(1);
    expect(catalog.lookup(PDFName.of("OutputIntents"), PDFArray).size()).toBe(1);
    const xmp = new TextDecoder().decode(
      (catalog.lookup(PDFName.of("Metadata")) as PDFRawStream).contents,
    );
    expect(xmp).toContain("<pdfaid:part>3</pdfaid:part>");
    expect(xmp).toContain("<fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>");

    const spec = catalog.lookup(PDFName.of("AF"), PDFArray).lookup(0, PDFDict);
    expect(spec.get(PDFName.of("AFRelationship"))?.toString()).toBe("/Alternative");
    const file = spec.lookup(PDFName.of("EF"), PDFDict).lookup(PDFName.of("F")) as PDFRawStream;
    const xml = new TextDecoder().decode(decodePDFRawStream(file).decode());
    expect(xml).toContain("<ram:ID>RE-00002</ram:ID>");
    expect(xml).toContain("urn:cen.eu:en16931:2017</ram:ID>");

    // Keine Standardschrift mehr: alle Schriften eingebettet
    expect(Buffer.from(pdf).toString("latin1")).not.toContain("/BaseFont /Helvetica");
  });

  it("Text lässt sich trotz eingebetteter Schrift auslesen (Abnahmen, pdfText)", async () => {
    const lines = [
      {
        sku: "P-1",
        title: "Merino-Pullover",
        label: "M",
        quantity: 1,
        unitPrice: 10900,
        lineTotal: 10900,
        taxRate: 19,
      },
    ];
    const pdf = await renderInvoicePdf({
      displayNumber: "RE-00003",
      issuedAt: new Date("2026-10-26T10:00:00Z"),
      test: false,
      data: { ...data, lines },
    });
    const text = await pdfText(pdf);
    expect(text).toContain("RE-00003");
    expect(text).toContain("Jörg Müßig");
    expect(text).toContain("Merino-Pullover");
    expect(text).toMatch(/Gesamtbetrag \(brutto\)\n113,90\s€/);
  });

  it("Gutschrift (C8): eigener Titel, Bezug auf die Rechnung, wie das Geld zurückkommt", async () => {
    const lines = [
      {
        sku: "P-1",
        title: "Merino-Pullover",
        label: "M",
        quantity: 1,
        unitPrice: 10900,
        lineTotal: 10900,
        taxRate: 19,
      },
    ];
    const pdf = await renderInvoicePdf({
      displayNumber: "GS-00001",
      issuedAt: new Date("2026-12-23T10:00:00Z"),
      test: false,
      data: {
        ...data,
        lines,
        shipping: { label: "Versand (Deutschland)", gross: 0 },
        payment: { provider: "paypal", paidAt: "2026-12-23" },
        creditNote: {
          invoiceNumber: "RE-00003",
          invoiceDate: "2026-10-26",
          refund: "refunded",
          reason: "Widerruf",
        },
      },
    });
    if (process.env.CREDIT_PDF_OUT) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(process.env.CREDIT_PDF_OUT, pdf);
    }
    const doc = await PDFDocument.load(pdf);
    expect(doc.getTitle()).toBe("Gutschrift GS-00001");
    const text = await pdfText(pdf);
    expect(text).toContain("Gutschrift (Rechnungskorrektur)");
    expect(text).toContain("Zu Rechnung RE-00003 vom 26.10.2026");
    expect(text).toContain("über PayPal erstattet");
    expect(text).not.toContain("kostenlos");
    // Die eingebettete E-Rechnung ist eine Gutschrift (381)
    expect(Buffer.from(pdf).toString("latin1")).toContain("factur-x.xml");
  });
});
