import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { DunningLetter } from "@wawisys/db";
import { pdfText } from "../../e2e/pdf-text";
import { dunningParagraphs, dunningRows, renderDunningLetter } from "./dunning-pdf";

/* Mahnung als PDF (Phase O2) */
const letter = (level: number, extra: Partial<DunningLetter> = {}): DunningLetter => ({
  notice: {
    id: "00000000-0000-4000-8000-000000000001",
    tenantId: "00000000-0000-4000-8000-000000000002",
    orderId: "00000000-0000-4000-8000-000000000003",
    level,
    label: ["", "Zahlungserinnerung", "1. Mahnung", "Letzte Mahnung"][level]!,
    fee: level > 1 ? 250 : 0,
    fees: level > 1 ? (level - 1) * 250 : 0,
    amount: 11900 + (level > 1 ? (level - 1) * 250 : 0),
    deadline: "2027-01-31",
    paid: 0,
    interest: 0,
    manual: false,
    createdAt: new Date("2027-01-21T09:00:00Z"),
  },
  earlier:
    level === 3
      ? [{ label: "1. Mahnung", fee: 250, createdAt: new Date("2027-01-11T09:00:00Z") }]
      : [],
  seller: {
    name: "Grillhaus GmbH",
    street: "Werkstr. 5",
    postalCode: "20095",
    city: "Hamburg",
    email: "shop@grillhaus.test",
    phone: null,
    vatId: "DE123456789",
    taxNumber: null,
    bankAccountHolder: null,
    iban: "DE89370400440532013000",
    bic: null,
  },
  order: {
    number: 1042,
    test: false,
    total: 11900,
    credited: 0,
    billingAddress: {
      name: "Erika Mustermann",
      company: "Muster KG",
      street: "Hauptstr. 1",
      postalCode: "10115",
      city: "Berlin",
      country: "DE",
    },
    email: "einkauf@muster.test",
    paymentDueAt: new Date("2027-01-01T09:00:00Z"),
  },
  invoice: { number: "R-2027-0007", issuedAt: new Date("2026-12-02T09:00:00Z") },
  interest: null,
  ...extra,
});

describe("Mahnung", () => {
  it("Text je Stufe: Erinnerung freundlich, letzte mit Folgen", () => {
    expect(dunningParagraphs(letter(1), 3)[0]).toMatch(
      /Rechnung R-2027-0007 vom 02\.12\.2026 .*fällig am 01\.01\.2027.*bis zum 31\.01\.2027/,
    );
    expect(dunningParagraphs(letter(2), 3)[0]).toMatch(/trotz unserer Zahlungserinnerung/);
    const last = dunningParagraphs(letter(3), 3);
    expect(last[0]).toMatch(/letzte Mahnung/);
    expect(last[1]).toMatch(/Mahnverfahren/);
  });

  it("Posten: Rechnung, frühere Gebühren, Gebühr dieser Stufe", () => {
    expect(dunningRows(letter(1)).map((r) => r.amount)).toEqual([11900]);
    expect(dunningRows(letter(3))).toEqual([
      { label: "Rechnung R-2027-0007 vom 02.12.2026", amount: 11900 },
      { label: "Mahngebühr (1. Mahnung vom 11.01.2027)", amount: 250 },
      { label: "Mahngebühr (Letzte Mahnung)", amount: 250 },
    ]);
  });

  it("PDF mit Betrag, Frist und Bankverbindung", async () => {
    const pdf = await renderDunningLetter(letter(3), 3);
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("Letzte Mahnung – Bestellung 1042");
    const text = await pdfText(pdf);
    for (const part of [
      "Letzte Mahnung",
      "Muster KG",
      "124,00",
      "31.01.2027",
      "DE89 3704 0044 0532 0130 00",
      "Verwendungszweck: Rechnung R-2027-0007",
    ])
      expect(text).toContain(part);
  });

  it("Teilzahlung und Verzugszinsen (O3): eigene Posten, Text nennt den Rest", () => {
    const base = letter(2);
    const partial = letter(2, {
      notice: { ...base.notice, paid: 5000, interest: 123, amount: 11900 + 250 + 123 - 5000 },
      interest: { rate: 10.27, from: new Date("2027-01-09T09:00:00Z") },
    });
    const rows = dunningRows(partial);
    expect(rows.slice(-2)).toEqual([
      { label: "Verzugszinsen (10,27 % im Jahr seit 09.01.2027)", amount: 123 },
      { label: "abzüglich Zahlungen", amount: -5000 },
    ]);
    expect(rows.reduce((a, r) => a + r.amount, 0)).toBe(partial.notice.amount);
    expect(dunningParagraphs(partial, 3)[0]).toContain("noch nicht der ganze Betrag eingegangen");
    expect(dunningParagraphs(base, 3)[0]).toContain("noch keine Zahlung eingegangen");
  });
});
