import { describe, expect, it } from "vitest";
import {
  formatBillingInvoiceNumber,
  servicePeriod,
  splitGross,
  tariffInvoiceData,
  type BillingSeller,
} from "./billing-invoice-rules.js";
import { buildCiiXml } from "./e-invoice.js";
import { grossCents, PLANS } from "./plans.js";

const seller: BillingSeller = {
  name: "Studio Luy UG (haftungsbeschränkt)",
  street: "Norderreihe 21",
  postalCode: "22767",
  city: "Hamburg",
  country: "DE",
  email: "hello@wawisys.com",
  phone: null,
  vatId: "DE459298622",
  taxNumber: null,
  bankAccountHolder: null,
  iban: null,
  bic: null,
  register: ["Amtsgericht Hamburg, HRB 195975"],
};
const buyer = {
  name: "Strickstube GmbH",
  company: "Strickstube GmbH",
  street: "Wollweg 3",
  postalCode: "20095",
  city: "Hamburg",
  country: "DE",
  email: "inhaber@strickstube.test",
};

describe("Rechnungen an Händler (T3)", () => {
  it("Nummern je Jahr, fünfstellig", () => {
    expect(formatBillingInvoiceNumber(2026, 1)).toBe("WS-2026-00001");
    expect(formatBillingInvoiceNumber(2027, 12345)).toBe("WS-2027-12345");
  });

  it("19 % aus dem Bruttobetrag – passt zu den Preisen der PayPal-Pläne", () => {
    expect(splitGross(11900)).toEqual({ gross: 11900, net: 10000, tax: 1900 });
    for (const plan of PLANS) {
      for (const billing of ["monthly", "yearly"] as const) {
        const gross = grossCents(plan.id, billing);
        const { net, tax } = splitGross(gross);
        expect(net + tax).toBe(gross);
        expect(Math.round(net * 1.19)).toBe(gross);
      }
    }
  });

  it("Leistungszeitraum ab dem Zahltag in Berliner Zeit, Monatsenden gekappt", () => {
    // 23:30 UTC am 31.12. ist in Berlin schon der 01.01.
    expect(servicePeriod(new Date("2026-12-31T23:30:00Z"), "monthly")).toEqual({
      periodStart: "2027-01-01",
      periodEnd: "2027-01-31",
    });
    expect(servicePeriod(new Date("2026-01-31T10:00:00Z"), "monthly")).toEqual({
      periodStart: "2026-01-31",
      periodEnd: "2026-02-27",
    });
    expect(servicePeriod(new Date("2026-12-15T10:00:00Z"), "monthly")).toEqual({
      periodStart: "2026-12-15",
      periodEnd: "2027-01-14",
    });
    expect(servicePeriod(new Date("2028-02-29T10:00:00Z"), "yearly")).toEqual({
      periodStart: "2028-02-29",
      periodEnd: "2029-02-27",
    });
  });

  const data = tariffInvoiceData({
    seller,
    buyer,
    plan: "shop",
    billing: "yearly",
    grossCents: 11900,
    paidAt: new Date("2026-12-25T09:00:00Z"),
    period: { periodStart: "2026-12-25", periodEnd: "2027-12-24" },
    reference: "I-ABC123",
  });

  it("Rechnungsdaten: eine Leistung, 19 %, bezahlt über PayPal, ohne Versand", () => {
    expect(data.lines).toHaveLength(1);
    expect(data.lines[0]).toMatchObject({ title: "wawisys Tarif Shop, jährlich", taxRate: 19 });
    expect(data.total).toEqual({ gross: 11900, net: 10000, tax: 1900 });
    expect(data.taxGroups).toEqual([{ rate: 19, gross: 11900, net: 10000, tax: 1900 }]);
    expect(data.payment).toEqual({ provider: "paypal", paidAt: "2026-12-25" });
    expect(data.shipping.gross).toBe(0);
    expect(data.service).toEqual({
      periodStart: "2026-12-25",
      periodEnd: "2027-12-24",
      reference: "I-ABC123",
    });
    expect(data.smallBusiness).toBe(false);
    expect(data.creditNote).toBeNull();
  });

  it("E-Rechnung: Leistungszeitraum statt Lieferdatum, Abo-Nummer als Bezug, kein Versand", () => {
    const xml = buildCiiXml(
      { displayNumber: "WS-2026-00001", issuedAt: new Date("2026-12-25T09:00:00Z"), data },
      "en16931",
    );
    expect(xml).toContain("<ram:TypeCode>380</ram:TypeCode>");
    expect(xml).toContain(
      '<ram:BillingSpecifiedPeriod><ram:StartDateTime><udt:DateTimeString format="102">20261225</udt:DateTimeString></ram:StartDateTime><ram:EndDateTime><udt:DateTimeString format="102">20271224</udt:DateTimeString></ram:EndDateTime></ram:BillingSpecifiedPeriod>',
    );
    expect(xml).toContain("<ram:BuyerReference>I-ABC123</ram:BuyerReference>");
    expect(xml).not.toContain("ActualDeliverySupplyChainEvent");
    expect(xml).not.toContain("BuyerOrderReferencedDocument");
    expect(xml).not.toContain("SpecifiedTradeAllowanceCharge");
    expect(xml).toContain("Leistungszeitraum 25.12.2026 bis 24.12.2027");
    expect(xml).toContain("<ram:TaxBasisTotalAmount>100.00</ram:TaxBasisTotalAmount>");
    expect(xml).toContain('<ram:TaxTotalAmount currencyID="EUR">19.00</ram:TaxTotalAmount>');
    expect(xml).toContain("<ram:GrandTotalAmount>119.00</ram:GrandTotalAmount>");
    expect(xml).toContain("<ram:DuePayableAmount>0.00</ram:DuePayableAmount>");
    expect(xml).toContain('schemeID="VA">DE459298622<');
    // Reihenfolge im Schema: Steuer → Leistungszeitraum → Zahlungsbedingungen
    expect(xml.indexOf("BillingSpecifiedPeriod")).toBeGreaterThan(
      xml.indexOf("ApplicableTradeTax"),
    );
    expect(xml.indexOf("BillingSpecifiedPeriod")).toBeLessThan(
      xml.indexOf("SpecifiedTradePaymentTerms"),
    );
  });

  it("Gutschrift: Typ 381 mit Bezug auf die Rechnung", () => {
    const credit = tariffInvoiceData({
      seller,
      buyer,
      plan: "shop",
      billing: "yearly",
      grossCents: 5950,
      paidAt: new Date("2027-03-01T09:00:00Z"),
      period: { periodStart: "2026-12-25", periodEnd: "2027-12-24" },
      reference: "I-ABC123",
      credit: {
        invoiceNumber: "WS-2026-00001",
        invoiceDate: "2026-12-25",
        reason: "Tarifwechsel",
      },
    });
    const xml = buildCiiXml(
      { displayNumber: "WS-2027-00004", issuedAt: new Date("2027-03-01T09:00:00Z"), data: credit },
      "en16931",
    );
    expect(xml).toContain("<ram:TypeCode>381</ram:TypeCode>");
    expect(xml).toContain("<ram:IssuerAssignedID>WS-2026-00001</ram:IssuerAssignedID>");
    expect(xml).toContain("<ram:GrandTotalAmount>59.50</ram:GrandTotalAmount>");
  });
});
