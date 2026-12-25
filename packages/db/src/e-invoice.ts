import type { InvoiceData, InvoiceParty } from "./invoice-rules.js";

/*
 * E-Rechnung (Phase H1): XML nach EN 16931 in der Syntax CII (UN/CEFACT Cross Industry Invoice
 * D16B) aus den eingefrorenen Rechnungsdaten – ohne Datenbank, gleiche Daten ergeben dasselbe XML.
 *
 * - `profile: "en16931"` → Factur-X/ZUGFeRD 2.3, Profil EN 16931 (eingebettet in die PDF/A-3)
 * - `profile: "xrechnung"` → XRechnung 3.0 (CII), eigene Datei für Kunden, die sie verlangen
 *
 * Beträge: Die Steueraufschlüsselung übernimmt `taxGroups` der Rechnung unverändert, damit XML und
 * PDF dieselben Zahlen zeigen (BR-CO-17 erlaubt je Satz ±1 € Abweichung von Basis × Satz). Die
 * Netto-Positionen, der Versand als Zuschlag und der Rabattcode als Abschlag werden je Satz so
 * gerundet, dass ihre Summe genau die Basis des Satzes ergibt (BR-S-08); ein Rundungsrest von
 * wenigen Cent landet in der größten Position.
 */

export type EInvoiceProfile = "en16931" | "xrechnung";

export interface EInvoiceInput {
  displayNumber: string;
  issuedAt: Date;
  data: InvoiceData;
}

export const GUIDELINE = {
  en16931: "urn:cen.eu:en16931:2017",
  xrechnung: "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0",
} as const;

const SMALL_BUSINESS_NOTE = "Kleinunternehmer gemäß § 19 UStG, keine Umsatzsteuer ausgewiesen";

/** Was einer XRechnung fehlt (Kontakt des Verkäufers ist dort Pflicht, BR-DE-2/5/6/7) */
export function xrechnungMissing(data: InvoiceData): string[] {
  const missing: string[] = [];
  if (!data.seller.phone?.trim()) missing.push("Telefon");
  if (!data.seller.email?.trim()) missing.push("E-Mail");
  return missing;
}

// ---------------------------------------------------------------------------------------------
// Beträge

interface RateBlock {
  rate: number;
  category: "S" | "Z" | "E";
  /** Basis und Steuer in Cent, wie auf der PDF */
  net: number;
  tax: number;
  lines: { index: number; net: number }[];
  /** Versandanteil und Rabattanteil netto (Cent) */
  charge: number;
  allowance: number;
}

const netOf = (gross: number, rate: number) =>
  rate > 0 ? Math.round((gross * 100) / (100 + rate)) : gross;

/** Anteile eines Betrags nach Gewichten, Rest beim letzten – Summe bleibt exakt */
function split(amount: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  let left = amount;
  return weights.map((w, i) => {
    if (i === weights.length - 1) return left;
    const part = total > 0 ? Math.round((amount * w) / total) : 0;
    left -= part;
    return part;
  });
}

export function rateBlocks(data: InvoiceData): RateBlock[] {
  const groups = data.taxGroups;
  // Bruttowaren je Satz vor Rabatt
  const goods = groups.map((g) =>
    data.lines.filter((l) => l.taxRate === g.rate).reduce((a, l) => a + l.lineTotal, 0),
  );
  // Versand anteilig wie in taxGroups (Nebenleistung folgt der Hauptleistung)
  const shipping = split(
    data.shipping.gross,
    groups.map((g) => g.gross),
  );
  // Rabatt je Satz = was zwischen Waren + Versandanteil und der Gruppe fehlt
  const discount = groups.map((g, i) => goods[i]! + shipping[i]! - g.gross);
  // Selten (Rundung beim Aufteilen) wird ein Anteil negativ: dann zum Versand der Gruppe schieben
  for (let i = 0; i < groups.length; i++) {
    if (discount[i]! < 0) {
      shipping[i] = shipping[i]! - discount[i]!;
      discount[i] = 0;
    }
  }

  return groups.map((g, i) => {
    const category = data.smallBusiness ? "E" : g.rate > 0 ? "S" : "Z";
    const rate = data.smallBusiness ? 0 : g.rate;
    const lines = data.lines
      .map((l, index) => ({ index, net: netOf(l.lineTotal, rate), rate: l.taxRate }))
      .filter((l) => l.rate === g.rate)
      .map(({ index, net }) => ({ index, net }));
    const charge = netOf(Math.max(0, shipping[i]!), rate);
    const allowance = netOf(discount[i]!, rate);
    // Kleinunternehmer: alle Positionen mit 0 %, also Brutto = Netto
    const net = g.net;
    const tax = g.tax;
    const sum = lines.reduce((a, l) => a + l.net, 0) + charge - allowance;
    const rest = net - sum;
    if (rest !== 0 && lines.length > 0) {
      const largest = lines.reduce((a, b) => (b.net > a.net ? b : a));
      largest.net += rest;
    }
    // Ohne Position (nur theoretisch) gleicht der Abschlag den Rest aus
    return {
      rate,
      category,
      net,
      tax,
      lines,
      charge,
      allowance: lines.length ? allowance : allowance - rest,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// XML

const escape = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Steuerzeichen sind in XML 1.0 nicht erlaubt
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

const amount = (cents: number) => (cents / 100).toFixed(2);
/** Preis je Stück: bis zu 4 Nachkommastellen, ohne überflüssige Nullen nach der zweiten */
const price = (cents: number, quantity: number) => {
  const value = (cents / quantity / 100).toFixed(4);
  return value.replace(/(\.\d\d\d?)0+$/, "$1").replace(/(\.\d\d)0$/, "$1");
};
const date102 = (iso: string) => iso.slice(0, 10).replace(/-/g, "");
const berlinDate = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }); // JJJJ-MM-TT

function el(tag: string, content: string | null | undefined, attrs = ""): string {
  if (content == null || content === "") return "";
  return `<${tag}${attrs}>${content}</${tag}>`;
}
const text = (tag: string, value: string | null | undefined, attrs = "") =>
  value?.trim() ? el(tag, escape(value.trim()), attrs) : "";

function address(p: InvoiceParty): string {
  return el(
    "ram:PostalTradeAddress",
    text("ram:PostcodeCode", p.postalCode) +
      text("ram:LineOne", p.street) +
      text("ram:LineTwo", p.street2) +
      text("ram:CityName", p.city) +
      text("ram:CountryID", p.country.toUpperCase()),
  );
}

const partyName = (p: InvoiceParty) => (p.company?.trim() ? p.company : p.name);

const PAYMENT_LABEL: Record<string, string> = {
  mollie: "Mollie",
  stripe: "Stripe",
  paypal: "PayPal",
  prepayment: "Vorkasse",
  invoice: "Rechnung",
};

/** UNTDID 4461: 58 = SEPA-Überweisung, 68 = Online-Zahlungsdienst */
function paymentMeans(data: InvoiceData): string {
  const provider = data.payment.provider;
  const online = ["mollie", "stripe", "paypal"].includes(provider);
  const label = PAYMENT_LABEL[provider] ?? provider;
  if (!online && data.seller.iban) {
    return el(
      "ram:SpecifiedTradeSettlementPaymentMeans",
      el("ram:TypeCode", "58") +
        text("ram:Information", label) +
        el(
          "ram:PayeePartyCreditorFinancialAccount",
          text("ram:IBANID", data.seller.iban.replace(/\s+/g, "")) +
            text("ram:AccountName", data.seller.bankAccountHolder),
        ) +
        (data.seller.bic?.trim()
          ? el("ram:PayeeSpecifiedCreditorFinancialInstitution", text("ram:BICID", data.seller.bic))
          : ""),
    );
  }
  return el(
    "ram:SpecifiedTradeSettlementPaymentMeans",
    el("ram:TypeCode", online ? "68" : "1") + text("ram:Information", label),
  );
}

function taxElement(category: string, rate: number, extra = ""): string {
  return (
    extra +
    el("ram:TypeCode", "VAT") +
    el("ram:CategoryCode", category) +
    el("ram:RateApplicablePercent", String(rate))
  );
}

export function buildCiiXml(invoice: EInvoiceInput, profile: EInvoiceProfile): string {
  const { data } = invoice;
  const blocks = rateBlocks(data);
  const lineNet = new Map<number, number>();
  const lineBlock = new Map<number, RateBlock>();
  for (const b of blocks) {
    for (const l of b.lines) {
      lineNet.set(l.index, l.net);
      lineBlock.set(l.index, b);
    }
  }

  const lines = data.lines
    .map((l, index) => {
      const block = lineBlock.get(index);
      if (!block) return "";
      const net = lineNet.get(index) ?? 0;
      const name = l.label?.trim() ? `${l.title} – ${l.label}` : l.title;
      return el(
        "ram:IncludedSupplyChainTradeLineItem",
        el("ram:AssociatedDocumentLineDocument", el("ram:LineID", String(index + 1))) +
          el(
            "ram:SpecifiedTradeProduct",
            text("ram:SellerAssignedID", l.sku) + text("ram:Name", name),
          ) +
          el(
            "ram:SpecifiedLineTradeAgreement",
            el("ram:NetPriceProductTradePrice", el("ram:ChargeAmount", price(net, l.quantity))),
          ) +
          el(
            "ram:SpecifiedLineTradeDelivery",
            el("ram:BilledQuantity", String(l.quantity), ' unitCode="H87"'),
          ) +
          el(
            "ram:SpecifiedLineTradeSettlement",
            el("ram:ApplicableTradeTax", taxElement(block.category, block.rate)) +
              el(
                "ram:SpecifiedTradeSettlementLineMonetarySummation",
                el("ram:LineTotalAmount", amount(net)),
              ),
          ),
      );
    })
    .join("");

  const seller = data.seller;
  const sellerContact =
    seller.phone?.trim() || seller.email?.trim()
      ? el(
          "ram:DefinedTradeContact",
          text("ram:PersonName", seller.name) +
            (seller.phone?.trim()
              ? el("ram:TelephoneUniversalCommunication", text("ram:CompleteNumber", seller.phone))
              : "") +
            (seller.email?.trim()
              ? el("ram:EmailURIUniversalCommunication", text("ram:URIID", seller.email))
              : ""),
        )
      : "";
  const sellerParty = el(
    "ram:SellerTradeParty",
    // BR-CO-26: ohne USt-IdNr. braucht es eine Verkäufer-Kennung (BT-29) – die Steuernummer
    // allein (BT-32) zählt nicht, also steht sie dann auch hier
    (!seller.vatId?.trim() && seller.taxNumber?.trim() ? text("ram:ID", seller.taxNumber) : "") +
      text("ram:Name", seller.name) +
      sellerContact +
      address(seller) +
      (seller.email?.trim()
        ? el("ram:URIUniversalCommunication", text("ram:URIID", seller.email, ' schemeID="EM"'))
        : "") +
      (seller.vatId?.trim()
        ? el(
            "ram:SpecifiedTaxRegistration",
            text("ram:ID", seller.vatId.replace(/\s+/g, ""), ' schemeID="VA"'),
          )
        : "") +
      (seller.taxNumber?.trim()
        ? el("ram:SpecifiedTaxRegistration", text("ram:ID", seller.taxNumber, ' schemeID="FC"'))
        : ""),
  );
  const buyerParty = el(
    "ram:BuyerTradeParty",
    text("ram:Name", partyName(data.buyer)) +
      (data.buyer.company?.trim()
        ? el("ram:DefinedTradeContact", text("ram:PersonName", data.buyer.name))
        : "") +
      address(data.buyer) +
      (data.buyer.email?.trim()
        ? el("ram:URIUniversalCommunication", text("ram:URIID", data.buyer.email, ' schemeID="EM"'))
        : ""),
  );

  const notes = [
    data.smallBusiness ? SMALL_BUSINESS_NOTE : null,
    data.creditNote
      ? `Gutschrift zu Rechnung ${data.creditNote.invoiceNumber}: ${data.creditNote.reason}`
      : null,
    data.service
      ? `Leistungszeitraum ${data.service.periodStart.split("-").reverse().join(".")} bis ${data.service.periodEnd.split("-").reverse().join(".")}`
      : `Bestellung ${data.orderNumber} vom ${data.orderDate.split("-").reverse().join(".")}`,
  ]
    .filter(Boolean)
    .map((n) => el("ram:IncludedNote", text("ram:Content", n)))
    .join("");

  const taxes = blocks
    .map((b) =>
      el(
        "ram:ApplicableTradeTax",
        el("ram:CalculatedAmount", amount(b.tax)) +
          el("ram:TypeCode", "VAT") +
          (b.category === "E" ? text("ram:ExemptionReason", SMALL_BUSINESS_NOTE) : "") +
          el("ram:BasisAmount", amount(b.net)) +
          el("ram:CategoryCode", b.category) +
          el("ram:RateApplicablePercent", String(b.rate)),
      ),
    )
    .join("");

  const allowanceCharge = (charge: boolean, cents: number, reason: string, b: RateBlock) =>
    cents > 0
      ? el(
          "ram:SpecifiedTradeAllowanceCharge",
          el("ram:ChargeIndicator", el("udt:Indicator", charge ? "true" : "false")) +
            el("ram:ActualAmount", amount(cents)) +
            text("ram:Reason", reason) +
            el("ram:CategoryTradeTax", taxElement(b.category, b.rate)),
        )
      : "";
  const shippingLabel = data.shipping.label || "Versand";
  const discountLabel = data.discount?.code ? `Rabattcode ${data.discount.code}` : "Rabatt";
  const allowancesCharges = blocks
    .map(
      (b) =>
        allowanceCharge(true, b.charge, shippingLabel, b) +
        allowanceCharge(false, b.allowance, discountLabel, b),
    )
    .join("");

  const lineTotal = blocks.reduce((a, b) => a + b.lines.reduce((x, l) => x + l.net, 0), 0);
  const chargeTotal = blocks.reduce((a, b) => a + b.charge, 0);
  const allowanceTotal = blocks.reduce((a, b) => a + b.allowance, 0);
  const basis = blocks.reduce((a, b) => a + b.net, 0);
  const taxTotal = blocks.reduce((a, b) => a + b.tax, 0);
  const grand = basis + taxTotal;
  const paid = data.payment.paidAt ? grand : 0;
  const due = grand - paid;

  const german = (d: string) => d.split("-").reverse().join(".");
  const credit = data.creditNote ?? null;
  const dueDate = !data.payment.paidAt && !credit ? data.payment.dueDate : null;
  const terms = credit
    ? data.payment.paidAt
      ? `Erstattet am ${german(data.payment.paidAt)}.`
      : credit.refund === "credited"
        ? `Wird mit Rechnung ${credit.invoiceNumber} verrechnet.`
        : "Wird auf das Konto des Kunden überwiesen."
    : data.payment.paidAt
      ? `Bezahlt am ${german(data.payment.paidAt)}.`
      : dueDate
        ? `Zahlbar bis ${german(dueDate)} ohne Abzug.`
        : "Zahlbar sofort ohne Abzug.";

  const settlement = el(
    "ram:ApplicableHeaderTradeSettlement",
    el("ram:InvoiceCurrencyCode", "EUR") +
      paymentMeans(data) +
      taxes +
      // BT-73/74: Leistungszeitraum bei Leistungen (T3) statt eines Lieferdatums
      (data.service
        ? el(
            "ram:BillingSpecifiedPeriod",
            el(
              "ram:StartDateTime",
              el("udt:DateTimeString", date102(data.service.periodStart), ' format="102"'),
            ) +
              el(
                "ram:EndDateTime",
                el("udt:DateTimeString", date102(data.service.periodEnd), ' format="102"'),
              ),
          )
        : "") +
      allowancesCharges +
      el(
        "ram:SpecifiedTradePaymentTerms",
        text("ram:Description", terms) +
          (dueDate
            ? el("ram:DueDateDateTime", el("udt:DateTimeString", date102(dueDate), ' format="102"'))
            : ""),
      ) +
      el(
        "ram:SpecifiedTradeSettlementHeaderMonetarySummation",
        el("ram:LineTotalAmount", amount(lineTotal)) +
          el("ram:ChargeTotalAmount", amount(chargeTotal)) +
          el("ram:AllowanceTotalAmount", amount(allowanceTotal)) +
          el("ram:TaxBasisTotalAmount", amount(basis)) +
          el("ram:TaxTotalAmount", amount(taxTotal), ' currencyID="EUR"') +
          el("ram:GrandTotalAmount", amount(grand)) +
          el("ram:TotalPrepaidAmount", amount(paid)) +
          el("ram:DuePayableAmount", amount(due)),
      ) +
      // BT-25/26: Gutschrift (381) mit Bezug auf die korrigierte Rechnung
      (credit
        ? el(
            "ram:InvoiceReferencedDocument",
            text("ram:IssuerAssignedID", credit.invoiceNumber) +
              el(
                "ram:FormattedIssueDateTime",
                el("qdt:DateTimeString", date102(credit.invoiceDate), ' format="102"'),
              ),
          )
        : ""),
  );

  const context = el(
    "rsm:ExchangedDocumentContext",
    (profile === "xrechnung"
      ? el(
          "ram:BusinessProcessSpecifiedDocumentContextParameter",
          el("ram:ID", "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0"),
        )
      : "") +
      el("ram:GuidelineSpecifiedDocumentContextParameter", el("ram:ID", GUIDELINE[profile])),
  );

  const document = el(
    "rsm:ExchangedDocument",
    text("ram:ID", invoice.displayNumber) +
      el("ram:TypeCode", data.creditNote ? "381" : "380") +
      el(
        "ram:IssueDateTime",
        el("udt:DateTimeString", date102(berlinDate(invoice.issuedAt)), ' format="102"'),
      ) +
      notes,
  );

  const transaction = el(
    "rsm:SupplyChainTradeTransaction",
    lines +
      el(
        "ram:ApplicableHeaderTradeAgreement",
        // BT-10 (in XRechnung Pflicht): ohne Leitweg-ID die Bestellnummer
        text("ram:BuyerReference", data.service?.reference ?? String(data.orderNumber)) +
          sellerParty +
          buyerParty +
          (data.service
            ? ""
            : el(
                "ram:BuyerOrderReferencedDocument",
                text("ram:IssuerAssignedID", String(data.orderNumber)),
              )),
      ) +
      el(
        "ram:ApplicableHeaderTradeDelivery",
        el(
          "ram:ShipToTradeParty",
          text("ram:Name", partyName(data.shipTo)) + address(data.shipTo),
        ) +
          (data.service
            ? ""
            : el(
                "ram:ActualDeliverySupplyChainEvent",
                el(
                  "ram:OccurrenceDateTime",
                  el("udt:DateTimeString", date102(data.deliveryDate), ' format="102"'),
                ),
              )),
      ) +
      settlement,
  );

  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"' +
    ' xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"' +
    ' xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"' +
    ' xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">' +
    context +
    document +
    transaction +
    "</rsm:CrossIndustryInvoice>\n"
  );
}
