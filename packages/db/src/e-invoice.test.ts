import { describe, expect, it } from "vitest";
import { buildCiiXml, rateBlocks, xrechnungMissing } from "./e-invoice.js";
import type { InvoiceData } from "./invoice-rules.js";
import { taxGroups } from "./order-rules.js";

/** Rechnungsdaten wie createInvoice sie einfriert: Rabatt je Position, Versand anteilig */
export function sample(over: Partial<InvoiceData> = {}): InvoiceData {
  const items = [
    {
      sku: "PUL-M",
      title: "Merino-Pullover",
      label: "M / Natur",
      quantity: 2,
      unitPrice: 8990,
      taxRate: 19,
      discount: 1798,
    },
    {
      sku: "BUCH-1",
      title: "Strickbuch",
      label: "",
      quantity: 1,
      unitPrice: 2490,
      taxRate: 7,
      discount: 249,
    },
    {
      sku: "GARN-3",
      title: "Garn & Nadeln <Set>",
      label: "Blau",
      quantity: 3,
      unitPrice: 333,
      taxRate: 19,
      discount: 100,
    },
  ];
  const shipping = 490;
  const groups = taxGroups(
    items.map((i) => ({ lineTotal: i.unitPrice * i.quantity - i.discount, taxRate: i.taxRate })),
    shipping,
  );
  const gross = groups.reduce((a, g) => a + g.gross, 0);
  return {
    seller: {
      name: "nordfaden GmbH",
      street: "Werkstr. 5",
      postalCode: "20095",
      city: "Hamburg",
      country: "DE",
      email: "shop@nordfaden.test",
      phone: "+49 40 123456",
      vatId: "DE123456789",
      taxNumber: null,
      bankAccountHolder: "nordfaden GmbH",
      iban: "DE89 3704 0044 0532 0130 00",
      bic: "COBADEFFXXX",
    },
    buyer: {
      name: "Jörg Müßig",
      company: "Müßig & Söhne",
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
    orderNumber: 1042,
    orderDate: "2026-12-18",
    deliveryDate: "2026-12-20",
    lines: items.map((i) => ({
      sku: i.sku,
      title: i.title,
      label: i.label,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.unitPrice * i.quantity,
      taxRate: i.taxRate,
    })),
    shipping: { label: "Versand (Deutschland)", gross: shipping },
    discount: { code: "WILLKOMMEN10", gross: items.reduce((a, i) => a + i.discount, 0) },
    taxGroups: groups,
    total: {
      gross,
      tax: groups.reduce((a, g) => a + g.tax, 0),
      net: groups.reduce((a, g) => a + g.net, 0),
    },
    smallBusiness: false,
    payment: { provider: "mollie", paidAt: "2026-12-18" },
    ...over,
  };
}

const invoice = (data: InvoiceData) => ({
  displayNumber: "RE-00042",
  issuedAt: new Date("2026-12-20T10:00:00Z"),
  data,
});

const value = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, "g"))].map((m) => m[1]);

describe("rateBlocks", () => {
  it("Positionen + Versand − Rabatt ergeben je Satz genau die Basis der PDF", () => {
    const data = sample();
    const blocks = rateBlocks(data);
    expect(blocks.map((b) => b.rate).sort()).toEqual([19, 7]);
    for (const b of blocks) {
      const group = data.taxGroups.find((g) => g.rate === b.rate)!;
      expect(b.net).toBe(group.net);
      expect(b.tax).toBe(group.tax);
      expect(b.lines.reduce((a, l) => a + l.net, 0) + b.charge - b.allowance).toBe(b.net);
      // BR-CO-17: Steuer ≈ Basis × Satz (±1 €)
      expect(Math.abs(b.tax - Math.round((b.net * b.rate) / 100))).toBeLessThanOrEqual(100);
    }
    expect(blocks.reduce((a, b) => a + b.charge, 0)).toBeGreaterThan(0);
  });

  it("ohne Rabatt und Versand keine Zu- und Abschläge", () => {
    const base = sample();
    const lines = base.lines;
    const groups = taxGroups(lines, 0);
    const blocks = rateBlocks({
      ...base,
      discount: null,
      shipping: { label: "Versand", gross: 0 },
      taxGroups: groups,
    });
    for (const b of blocks) {
      expect(b.charge).toBe(0);
      expect(b.allowance).toBe(0);
    }
  });
});

describe("buildCiiXml", () => {
  it("Summen stimmen mit der Rechnung überein, Texte sind maskiert", () => {
    const data = sample();
    const xml = buildCiiXml(invoice(data), "en16931");
    expect(value(xml, "ram:GrandTotalAmount")).toEqual([(data.total.gross / 100).toFixed(2)]);
    expect(value(xml, "ram:TaxBasisTotalAmount")).toEqual([(data.total.net / 100).toFixed(2)]);
    expect(value(xml, "ram:DuePayableAmount")).toEqual(["0.00"]);
    expect(xml).toContain("Garn &amp; Nadeln &lt;Set&gt; – Blau");
    expect(xml).toContain("urn:cen.eu:en16931:2017</ram:ID>");
    expect(xml).toContain('<ram:ID schemeID="VA">DE123456789</ram:ID>');
    expect(xml).toContain("<ram:TypeCode>68</ram:TypeCode>");
    expect(xml).toContain('<udt:DateTimeString format="102">20261220</udt:DateTimeString>');
  });

  it("XRechnung: eigene Kennung, Leitweg ersatzweise Bestellnummer", () => {
    const xml = buildCiiXml(invoice(sample()), "xrechnung");
    expect(xml).toContain("urn:xeinkauf.de:kosit:xrechnung_3.0");
    expect(value(xml, "ram:BuyerReference")).toEqual(["1042"]);
  });

  it("Vorkasse offen: Überweisung mit IBAN, Betrag fällig", () => {
    const data = sample({ payment: { provider: "prepayment", paidAt: null } });
    const xml = buildCiiXml(invoice(data), "xrechnung");
    expect(xml).toContain("<ram:TypeCode>58</ram:TypeCode>");
    expect(xml).toContain("<ram:IBANID>DE89370400440532013000</ram:IBANID>");
    expect(value(xml, "ram:DuePayableAmount")).toEqual([(data.total.gross / 100).toFixed(2)]);
  });

  it("Kauf auf Rechnung: Zahlungsziel als Fälligkeit", () => {
    const data = sample({ payment: { provider: "invoice", paidAt: null, dueDate: "2027-01-21" } });
    const xml = buildCiiXml(invoice(data), "xrechnung");
    expect(xml).toContain("<ram:TypeCode>58</ram:TypeCode>");
    expect(value(xml, "ram:Description")).toContain("Zahlbar bis 21.01.2027 ohne Abzug.");
    expect(xml).toMatch(/<ram:DueDateDateTime><udt:DateTimeString format="102">20270121</);
    expect(value(xml, "ram:DuePayableAmount")).toEqual([(data.total.gross / 100).toFixed(2)]);
  });

  it("Kleinunternehmer: Kategorie E mit Hinweis, keine Steuer", () => {
    const base = sample();
    const lines = base.lines.map((l) => ({ ...l, taxRate: 0 }));
    const groups = taxGroups(lines, 490);
    const data = sample({
      lines,
      discount: null,
      taxGroups: groups,
      smallBusiness: true,
      total: { gross: groups[0]!.gross, net: groups[0]!.gross, tax: 0 },
      seller: { ...base.seller, vatId: null, taxNumber: "22/815/08154" },
    });
    const xml = buildCiiXml(invoice(data), "en16931");
    expect(value(xml, "ram:CategoryCode").every((c) => c === "E")).toBe(true);
    expect(xml).toContain("§ 19 UStG");
    expect(value(xml, "ram:TaxTotalAmount")).toEqual(["0.00"]);
    expect(xml).toContain('<ram:ID schemeID="FC">22/815/08154</ram:ID>');
    // BR-CO-26: ohne USt-IdNr. Steuernummer auch als Verkäufer-Kennung (BT-29)
    expect(xml).toContain("<ram:SellerTradeParty><ram:ID>22/815/08154</ram:ID>");
  });

  it("XRechnung braucht Telefon und E-Mail des Verkäufers", () => {
    const data = sample();
    expect(xrechnungMissing(data)).toEqual([]);
    expect(
      xrechnungMissing({ ...data, seller: { ...data.seller, phone: null, email: " " } }),
    ).toEqual(["Telefon", "E-Mail"]);
  });
});
