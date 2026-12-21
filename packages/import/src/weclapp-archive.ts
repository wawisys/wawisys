import type { Address, ArchiveInput, ArchiveLine } from "@wawisys/db";
import type { WeclappClient } from "./weclapp.js";

/*
 * Archiv aus weclapp (Phase I, Sprint I2): Aufträge (`salesOrder`) sowie Rechnungen und
 * Gutschriften (`salesInvoice`) mit PDF. Nach bestem Wissen über die REST-API v2 gebaut – die
 * Referenz ist öffentlich nicht lesbar (Len, 21.12.: beim ersten echten Umzug abgleichen). Darum
 * liest die Abbildung tolerant: Zahlen als Text oder Zahl, fehlende Felder sind kein Fehler.
 * Datumsangaben in weclapp: Millisekunden seit 1970.
 */

export interface WeclappRecordAddress {
  company?: string;
  firstName?: string;
  lastName?: string;
  street1?: string;
  street2?: string;
  zipcode?: string;
  city?: string;
  countryCode?: string;
}

export interface WeclappRecordItem {
  articleNumber?: string;
  title?: string;
  quantity?: string | number;
  unitPrice?: string | number;
  netAmount?: string | number;
  grossAmount?: string | number;
  taxId?: string;
}

export interface WeclappSalesOrder {
  id: string;
  orderNumber?: string;
  orderDate?: number;
  status?: string;
  customerId?: string;
  invoiceAddress?: WeclappRecordAddress;
  deliveryAddress?: WeclappRecordAddress;
  recordEmailAddresses?: { toAddresses?: string };
  orderItems?: WeclappRecordItem[];
  netAmount?: string | number;
  grossAmount?: string | number;
  recordCurrencyName?: string;
}

export interface WeclappSalesInvoice {
  id: string;
  invoiceNumber?: string;
  invoiceDate?: number;
  status?: string;
  salesInvoiceType?: string;
  customerId?: string;
  salesOrderId?: string;
  salesOrders?: { id: string }[];
  invoiceAddress?: WeclappRecordAddress;
  deliveryAddress?: WeclappRecordAddress;
  recordEmailAddresses?: { toAddresses?: string };
  salesInvoiceItems?: WeclappRecordItem[];
  netAmount?: string | number;
  grossAmount?: string | number;
  recordCurrencyName?: string;
}

const ORDER_STATUS: Record<string, string> = {
  ORDER_ENTRY_IN_PROGRESS: "In Erfassung",
  ORDER_CONFIRMATION_PRINTED: "Bestätigt",
  ORDER_ENTRY_COMPLETED: "Erfasst",
  SHIPPED: "Versendet",
  INVOICED: "Berechnet",
  CLOSED: "Abgeschlossen",
  MANUALLY_CLOSED: "Manuell abgeschlossen",
  CANCELLED: "Storniert",
};

const INVOICE_STATUS: Record<string, string> = {
  NEW: "Neu",
  DOCUMENT_CREATED: "Beleg erstellt",
  BOOKED: "Gebucht",
  OPEN_ITEM_CREATED: "Offener Posten",
  PARTIALLY_PAID: "Teilweise bezahlt",
  PAID: "Bezahlt",
  CANCELLED: "Storniert",
};

/** Text oder Zahl → Zahl; Unlesbares → null */
function num(value: string | number | undefined): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

const cents = (value: string | number | undefined) => {
  const n = num(value);
  return n === null ? null : Math.round(n * 100);
};

/** Millisekunden → JJJJ-MM-TT (Berliner Tag) */
export function weclappDate(ms: number | undefined): string | null {
  if (ms === undefined || !Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
}

function address(a: WeclappRecordAddress | undefined): Address | null {
  if (!a) return null;
  const name = [a.firstName, a.lastName].filter(Boolean).join(" ").trim();
  if (!name && !a.company && !a.street1) return null;
  return {
    name: name || a.company || "",
    ...(a.company && name ? { company: a.company } : {}),
    street: a.street1 ?? "",
    ...(a.street2 ? { street2: a.street2 } : {}),
    postalCode: a.zipcode ?? "",
    city: a.city ?? "",
    country: (a.countryCode ?? "DE").toUpperCase(),
  };
}

function partyName(a: WeclappRecordAddress | undefined): string {
  if (!a) return "";
  return a.company?.trim() || [a.firstName, a.lastName].filter(Boolean).join(" ").trim();
}

/** Erste Adresse aus „a@x.de; b@y.de“ */
function firstEmail(list: string | undefined): string | null {
  const email = list
    ?.split(/[;,\s]+/)
    .map((e) => e.trim())
    .find((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
  return email?.toLowerCase() ?? null;
}

function lines(items: WeclappRecordItem[] | undefined, taxes: Map<string, number>): ArchiveLine[] {
  return (items ?? []).map((item) => {
    const quantity = num(item.quantity) ?? 1;
    const rate = item.taxId !== undefined ? (taxes.get(item.taxId) ?? null) : null;
    const net = cents(item.netAmount);
    const total =
      cents(item.grossAmount) ??
      (net !== null && rate !== null ? Math.round((net * (100 + rate)) / 100) : (net ?? 0));
    return {
      sku: item.articleNumber || null,
      title: item.title?.trim() || item.articleNumber || "Position",
      quantity,
      unitPrice: quantity ? Math.round(total / quantity) : total,
      total,
      taxRate: rate,
    };
  });
}

function totals(record: { netAmount?: string | number; grossAmount?: string | number }) {
  const gross = cents(record.grossAmount);
  const net = cents(record.netAmount);
  return {
    totalGross: Math.abs(gross ?? net ?? 0),
    totalNet: net === null ? null : Math.abs(net),
    totalTax: gross !== null && net !== null ? Math.abs(gross - net) : null,
  };
}

export function mapWeclappOrder(
  order: WeclappSalesOrder,
  taxes: Map<string, number>,
): ArchiveInput | null {
  const date = weclappDate(order.orderDate);
  if (!date) return null;
  return {
    source: "weclapp",
    kind: "order",
    externalId: order.id,
    number: order.orderNumber || order.id,
    date,
    status: order.status ? (ORDER_STATUS[order.status] ?? order.status) : null,
    orderRef: null,
    customerRef: order.customerId ?? null,
    email: firstEmail(order.recordEmailAddresses?.toAddresses),
    name: partyName(order.invoiceAddress) || partyName(order.deliveryAddress),
    billingAddress: address(order.invoiceAddress),
    shippingAddress: address(order.deliveryAddress),
    lines: lines(order.orderItems, taxes),
    currency: order.recordCurrencyName || "EUR",
    ...totals(order),
  };
}

export function mapWeclappInvoice(
  invoice: WeclappSalesInvoice,
  taxes: Map<string, number>,
): ArchiveInput | null {
  const date = weclappDate(invoice.invoiceDate);
  if (!date) return null;
  const credit = /CREDIT/i.test(invoice.salesInvoiceType ?? "");
  return {
    source: "weclapp",
    kind: credit ? "credit_note" : "invoice",
    externalId: invoice.id,
    number: invoice.invoiceNumber || invoice.id,
    date,
    status: invoice.status ? (INVOICE_STATUS[invoice.status] ?? invoice.status) : null,
    orderRef: invoice.salesOrderId ?? invoice.salesOrders?.[0]?.id ?? null,
    customerRef: invoice.customerId ?? null,
    email: firstEmail(invoice.recordEmailAddresses?.toAddresses),
    name: partyName(invoice.invoiceAddress),
    billingAddress: address(invoice.invoiceAddress),
    shippingAddress: address(invoice.deliveryAddress),
    lines: lines(invoice.salesInvoiceItems, taxes),
    currency: invoice.recordCurrencyName || "EUR",
    ...totals(invoice),
  };
}

export interface ArchivePage {
  documents: ArchiveInput[];
  /** Lädt die PDF des Belegs; null, wenn die Quelle keine hat */
  pdf: (doc: ArchiveInput) => Promise<Uint8Array | null>;
}

/** Zeitraum in Millisekunden (einschließlich), JJJJ-MM-TT in Berliner Zeit */
function range(from: string, to: string): { from: number; to: number } {
  const start = new Date(`${from}T00:00:00+01:00`).getTime();
  const end = new Date(`${to}T23:59:59+01:00`).getTime();
  // Sommerzeit: eine Stunde Luft an beiden Enden, das Datum prüft die Abbildung
  return { from: start - 3_600_000, to: end + 3_600_000 };
}

const within = (date: string, from: string, to: string) => date >= from && date <= to;

/** Aufträge, dann Rechnungen und Gutschriften im Zeitraum, seitenweise */
export async function* weclappArchive(
  client: WeclappClient,
  period: { from: string; to: string },
): AsyncGenerator<ArchivePage> {
  const taxes = new Map<string, number>();
  for (const tax of await client
    .allOf<{ id: string; taxValue?: string | number }>("tax")
    .catch(() => [])) {
    const value = num(tax.taxValue);
    if (value !== null) taxes.set(tax.id, value);
  }
  const { from, to } = range(period.from, period.to);
  const pdf = (path: (id: string) => string) => (doc: ArchiveInput) =>
    client.download(path(encodeURIComponent(doc.externalId)));

  for await (const page of client.pagesOf<WeclappSalesOrder>("salesOrder", {
    "orderDate-ge": from,
    "orderDate-le": to,
    sort: "orderDate",
  })) {
    yield {
      documents: page
        .map((o) => mapWeclappOrder(o, taxes))
        .filter((d): d is ArchiveInput => !!d && within(d.date, period.from, period.to)),
      pdf: pdf((id) => `salesOrder/id/${id}/downloadLatestOrderConfirmationPdf`),
    };
  }
  for await (const page of client.pagesOf<WeclappSalesInvoice>("salesInvoice", {
    "invoiceDate-ge": from,
    "invoiceDate-le": to,
    sort: "invoiceDate",
  })) {
    yield {
      documents: page
        .map((i) => mapWeclappInvoice(i, taxes))
        .filter((d): d is ArchiveInput => !!d && within(d.date, period.from, period.to)),
      pdf: pdf((id) => `salesInvoice/id/${id}/downloadLatestSalesInvoicePdf`),
    };
  }
}
