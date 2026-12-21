import { describe, expect, it } from "vitest";
import { mapPlentyOrder, plentyArchive, plentyDate, type PlentyOrder } from "./plenty-archive.js";
import { PlentyClient } from "./plenty.js";
import {
  mapWeclappInvoice,
  mapWeclappOrder,
  weclappArchive,
  weclappDate,
  type WeclappSalesInvoice,
  type WeclappSalesOrder,
} from "./weclapp-archive.js";
import { WeclappClient } from "./weclapp.js";

/* Archiv (Phase I) gegen nachgebaute Antworten – die echten APIs gleichen wir beim ersten Umzug ab. */

const taxes = new Map([
  ["t19", 19],
  ["t7", 7],
]);

const weclappOrder: WeclappSalesOrder = {
  id: "so1",
  orderNumber: "AB-1001",
  // 31.12.2024, 23:30 Uhr UTC = 1.1.2025 in Berlin
  orderDate: Date.UTC(2024, 11, 31, 23, 30),
  status: "SHIPPED",
  customerId: "party-7",
  invoiceAddress: {
    company: "Wolle & Co",
    firstName: "Anna",
    lastName: "Alt",
    street1: "Hauptstr. 1",
    zipcode: "10115",
    city: "Berlin",
    countryCode: "de",
  },
  deliveryAddress: {
    firstName: "Anna",
    lastName: "Alt",
    street1: "Nebenweg 2",
    zipcode: "20095",
    city: "Hamburg",
    countryCode: "DE",
  },
  recordEmailAddresses: { toAddresses: "Anna@Example.com; buchhaltung@example.com" },
  orderItems: [
    {
      articleNumber: "PUL-M",
      title: "Pullover",
      quantity: "2",
      netAmount: "151.26",
      grossAmount: "180.00",
      taxId: "t19",
    },
    { articleNumber: "BUCH", title: "Strickbuch", quantity: "1", netAmount: "18.69", taxId: "t7" },
  ],
  netAmount: "169.95",
  grossAmount: "200.00",
  recordCurrencyName: "EUR",
};

describe("Archiv aus weclapp", () => {
  it("Auftrag: Berliner Datum, Adressen, E-Mail, Positionen brutto", () => {
    const doc = mapWeclappOrder(weclappOrder, taxes)!;
    expect(doc).toMatchObject({
      source: "weclapp",
      kind: "order",
      externalId: "so1",
      number: "AB-1001",
      date: "2025-01-01",
      status: "Versendet",
      customerRef: "party-7",
      email: "anna@example.com",
      name: "Wolle & Co",
      totalGross: 20000,
      totalNet: 16995,
      totalTax: 3005,
    });
    expect(doc.billingAddress).toEqual({
      name: "Anna Alt",
      company: "Wolle & Co",
      street: "Hauptstr. 1",
      postalCode: "10115",
      city: "Berlin",
      country: "DE",
    });
    expect(doc.shippingAddress?.city).toBe("Hamburg");
    expect(doc.lines).toEqual([
      { sku: "PUL-M", title: "Pullover", quantity: 2, unitPrice: 9000, total: 18000, taxRate: 19 },
      // ohne Bruttobetrag: netto plus Steuersatz
      { sku: "BUCH", title: "Strickbuch", quantity: 1, unitPrice: 2000, total: 2000, taxRate: 7 },
    ]);
  });

  it("Rechnung und Gutschrift mit Bezug zum Auftrag, ohne Datum kein Beleg", () => {
    const invoice: WeclappSalesInvoice = {
      id: "si1",
      invoiceNumber: "RE-2025-4",
      invoiceDate: Date.UTC(2025, 0, 2, 10),
      status: "PAID",
      salesInvoiceType: "STANDARD_INVOICE",
      salesOrders: [{ id: "so1" }],
      grossAmount: "200.00",
      netAmount: "169.95",
    };
    expect(mapWeclappInvoice(invoice, taxes)).toMatchObject({
      kind: "invoice",
      number: "RE-2025-4",
      orderRef: "so1",
      status: "Bezahlt",
      date: "2025-01-02",
    });
    expect(
      mapWeclappInvoice(
        {
          ...invoice,
          id: "si2",
          salesInvoiceType: "CREDIT_NOTE",
          grossAmount: "-50",
          netAmount: "-42.02",
          salesOrderId: "so9",
        },
        taxes,
      ),
    ).toMatchObject({ kind: "credit_note", totalGross: 5000, totalNet: 4202, orderRef: "so9" });
    expect(mapWeclappOrder({ id: "x" }, taxes)).toBeNull();
    expect(weclappDate(undefined)).toBeNull();
  });

  it("liest Aufträge und Rechnungen im Zeitraum und lädt die PDF", async () => {
    const calls: string[] = [];
    const fake = (async (input: URL | string) => {
      const url = new URL(String(input));
      calls.push(url.pathname + url.search);
      const path = url.pathname.replace("/webapp/api/v2/", "");
      if (path === "tax") return Response.json({ result: [{ id: "t19", taxValue: "19" }] });
      if (path === "salesOrder") return Response.json({ result: [weclappOrder] });
      if (path === "salesInvoice") {
        return Response.json({
          result: [
            {
              id: "si1",
              invoiceNumber: "RE-1",
              invoiceDate: Date.UTC(2025, 0, 2),
              grossAmount: "10",
            },
          ],
        });
      }
      if (path === "salesInvoice/id/si1/downloadLatestSalesInvoicePdf") {
        return new Response(new Uint8Array([37, 80, 68, 70]), {
          headers: { "Content-Type": "application/pdf" },
        });
      }
      return new Response("", { status: 404 });
    }) as typeof fetch;
    const client = new WeclappClient("https://firma.weclapp.com", { token: "t" }, fake);
    const pages = [];
    for await (const page of weclappArchive(client, { from: "2025-01-01", to: "2025-01-31" }))
      pages.push(page);
    expect(pages.map((p) => p.documents.map((d) => d.number))).toEqual([["AB-1001"], ["RE-1"]]);
    expect(await pages[1]!.pdf(pages[1]!.documents[0]!)).toEqual(new Uint8Array([37, 80, 68, 70]));
    // Auftragsbestätigung gibt es hier nicht: kein Fehler, nur keine PDF
    expect(await pages[0]!.pdf(pages[0]!.documents[0]!)).toBeNull();
    const orderCall = calls.find((c) => c.startsWith("/webapp/api/v2/salesOrder?"))!;
    expect(orderCall).toContain("orderDate-ge=");
    expect(orderCall).toContain("orderDate-le=");
  });
});

const countries = new Map([
  [1, "DE"],
  [2, "AT"],
]);

const plentyOrder: PlentyOrder = {
  id: 4711,
  typeId: 1,
  statusId: 7,
  statusName: "Warenausgang gebucht",
  createdAt: "2025-03-01T10:00:00+01:00",
  amounts: [
    { isSystemCurrency: false, currency: "CHF", grossTotal: 999 },
    { isSystemCurrency: true, currency: "EUR", grossTotal: 54.9, netTotal: 46.13, vatTotal: 8.77 },
  ],
  orderItems: [
    {
      typeId: 1,
      orderItemName: "Pullover",
      quantity: 2,
      vatRate: 19,
      amounts: [{ isSystemCurrency: true, priceGross: 25 }],
      variation: { number: "PUL-M" },
    },
    {
      typeId: 3,
      orderItemName: "Teil im Set",
      quantity: 1,
      vatRate: 19,
      amounts: [{ isSystemCurrency: true, priceGross: 0 }],
    },
    {
      typeId: 6,
      orderItemName: "Versand",
      quantity: 1,
      vatRate: 19,
      amounts: [{ isSystemCurrency: true, priceGross: 4.9 }],
    },
  ],
  addresses: [
    {
      id: 10,
      name2: "Anna",
      name3: "Alt",
      address1: "Hauptstr.",
      address2: "1",
      postalCode: "10115",
      town: "Berlin",
      countryId: 1,
      options: [{ typeId: 5, value: "Anna@Example.com" }],
    },
    {
      id: 11,
      name1: "Wolle GmbH",
      name2: "Bert",
      name3: "Brot",
      address1: "Ring",
      address2: "5",
      postalCode: "1010",
      town: "Wien",
      countryId: 2,
    },
  ],
  addressRelations: [
    { typeId: 1, addressId: 10 },
    { typeId: 2, addressId: 11 },
  ],
  relations: [{ referenceType: "contact", referenceId: 99, relation: "receiver" }],
  documents: [
    {
      id: 501,
      type: "invoice",
      numberWithPrefix: "RE-501",
      createdAt: "2025-03-02T09:00:00+01:00",
    },
    { id: 502, type: "delivery_note", numberWithPrefix: "LS-1" },
  ],
};

describe("Archiv aus plentyONE", () => {
  it("Auftrag mit Rechnung als Dokument, Adressrollen, Systemwährung, ohne Bundle-Bestandteile", () => {
    const [order, invoice, ...rest] = mapPlentyOrder(plentyOrder, countries);
    expect(rest).toEqual([]);
    expect(order!.input).toMatchObject({
      source: "plenty",
      kind: "order",
      externalId: "4711",
      number: "4711",
      date: "2025-03-01",
      status: "Warenausgang gebucht",
      customerRef: "99",
      email: "anna@example.com",
      name: "Anna Alt",
      currency: "EUR",
      totalGross: 5490,
      totalNet: 4613,
      totalTax: 877,
    });
    expect(order!.input.billingAddress).toEqual({
      name: "Anna Alt",
      street: "Hauptstr. 1",
      postalCode: "10115",
      city: "Berlin",
      country: "DE",
    });
    expect(order!.input.shippingAddress).toMatchObject({
      name: "Bert Brot",
      company: "Wolle GmbH",
      country: "AT",
    });
    expect(order!.input.lines?.map((l) => [l.sku, l.title, l.quantity, l.total])).toEqual([
      ["PUL-M", "Pullover", 2, 5000],
      [null, "Versand", 1, 490],
    ]);
    expect(order!.documentId).toBeNull();
    expect(invoice!.input).toMatchObject({
      kind: "invoice",
      externalId: "document-501",
      number: "RE-501",
      date: "2025-03-02",
      orderRef: "4711",
    });
    expect(invoice!.documentId).toBe(501);
  });

  it("Gutschrift als eigener Auftrag mit Bezug, andere Auftragstypen fallen weg", () => {
    const [credit] = mapPlentyOrder(
      {
        ...plentyOrder,
        id: 4800,
        typeId: 4,
        orderReferences: [{ originOrderId: 4711, referenceType: "parent" }],
        documents: [
          {
            id: 601,
            type: "credit_note",
            numberWithPrefix: "GU-601",
            createdAt: "2025-03-05T12:00:00Z",
          },
        ],
      },
      countries,
    );
    expect(credit!.input).toMatchObject({
      kind: "credit_note",
      number: "GU-601",
      orderRef: "4711",
      date: "2025-03-05",
    });
    expect(credit!.documentId).toBe(601);
    expect(mapPlentyOrder({ ...plentyOrder, typeId: 7 }, countries)).toEqual([]);
    expect(plentyDate("kaputt")).toBeNull();
  });

  it("liest Aufträge und Gutschriften im Zeitraum und lädt Dokumente", async () => {
    const calls: string[] = [];
    const fake = (async (input: URL | string, init?: RequestInit) => {
      const url = new URL(String(input));
      calls.push(url.pathname + url.search);
      if (url.pathname === "/rest/login" && init?.method === "POST") {
        return Response.json({ access_token: "tok", expires_in: 3600 });
      }
      if (url.pathname === "/rest/orders/shipping/countries") {
        return Response.json([{ id: 1, isoCode2: "DE" }]);
      }
      if (url.pathname === "/rest/orders") {
        const entries = url.searchParams.get("typeId") === "1" ? [plentyOrder] : [];
        return Response.json({ page: 1, totalsCount: entries.length, isLastPage: true, entries });
      }
      if (url.pathname === "/rest/orders/documents/downloads/501") {
        return new Response(new Uint8Array([37, 80, 68, 70]));
      }
      return new Response("", { status: 404 });
    }) as typeof fetch;
    const client = new PlentyClient(
      "https://p1.my.plentysystems.com",
      { username: "rest", password: "x" },
      fake,
    );
    const pages = [];
    for await (const page of plentyArchive(client, { from: "2025-03-01", to: "2025-03-31" }))
      pages.push(page);
    const docs = pages.flatMap((p) => p.documents);
    expect(docs.map((d) => `${d.kind}:${d.number}`)).toEqual(["order:4711", "invoice:RE-501"]);
    const invoice = docs[1]!;
    expect(await pages[0]!.pdf(invoice)).toEqual(new Uint8Array([37, 80, 68, 70]));
    expect(await pages[0]!.pdf(docs[0]!)).toBeNull();
    const orderCall = calls.find((c) => c.startsWith("/rest/orders?") && c.includes("typeId=1"))!;
    expect(orderCall).toContain("createdAtFrom=2025-03-01");
    expect(calls.some((c) => c.startsWith("/rest/orders?") && c.includes("typeId=4"))).toBe(true);
  });
});
