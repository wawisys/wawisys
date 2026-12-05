import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { InvoiceData } from "@wawisys/db";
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
});
