import {
  effectiveReorderTemplate,
  fillReorderTemplate,
  purchaseNumber,
  type PurchaseOrderDetail,
  type ReorderSettings,
} from "@wawisys/db";

type MailTemplate = Pick<ReorderSettings, "mailSubject" | "mailBody">;

/** „2027-01-12“ → „12.01.2027“ */
const germanDay = (day: string | null) => (day ? day.split("-").reverse().join(".") : "");

/** An wen die Bestellung geht: Adresse der Nachbestell-Regel, sonst die des Lieferanten */
export const purchaseRecipient = (detail: PurchaseOrderDetail): string | null =>
  detail.order.mailTo ?? detail.supplier.email;

/**
 * Betreff und Text: Bestellungen des KI Automaten (Nachbestellen, M21) nehmen die Vorlage der
 * Firma bzw. des Lieferanten, alle anderen den festen Text.
 */
export function purchaseMailText(
  detail: PurchaseOrderDetail,
  companyName: string,
  template: MailTemplate,
  options: { attachment?: boolean } = {},
): { subject: string; body: string } {
  const { order, supplier, lines } = detail;
  if (order.origin !== "reorder") return orderMailText(detail, companyName, options);
  const mail = fillReorderTemplate(effectiveReorderTemplate(template, supplier), {
    number: purchaseNumber(order.number),
    company: companyName,
    supplier: supplier.name,
    contactName: supplier.contactName,
    customerNumber: supplier.customerNumber,
    expected: germanDay(order.expectedAt),
    lines,
  });
  return order.note ? { ...mail, body: `${mail.body}\n\n${order.note}` } : mail;
}

/**
 * Text der Bestellung an den Lieferanten. Preise stehen nicht drin – sie stehen im PDF (wenn die
 * Bestellung sie zeigt) bzw. gelten laut Lieferant.
 */
export function orderMailText(
  detail: PurchaseOrderDetail,
  companyName: string,
  options: { attachment?: boolean } = {},
): { subject: string; body: string } {
  const { order, supplier, lines } = detail;
  const subject = `Bestellung ${purchaseNumber(order.number)}`;
  const body = [
    supplier.contactName ? `Guten Tag ${supplier.contactName},` : "Guten Tag,",
    "",
    `hiermit bestellen wir${supplier.customerNumber ? ` (Kundennummer ${supplier.customerNumber})` : ""}:`,
    "",
    ...lines.map(
      (l) => `${l.quantity} × ${l.supplierSku ? `${l.supplierSku} ` : ""}${l.title} (${l.sku})`,
    ),
    "",
    ...(order.note ? [order.note, ""] : []),
    ...(options.attachment ? ["Die Bestellung finden Sie auch als PDF im Anhang.", ""] : []),
    "Bitte bestätigen Sie uns die Bestellung und den Liefertermin.",
    "",
    "Viele Grüße",
    companyName,
  ].join("\n");
  return { subject, body };
}

/** Bestellung als E-Mail aus dem eigenen Postfach (mailto:) */
export function orderMail(
  detail: PurchaseOrderDetail,
  companyName: string,
  template: MailTemplate,
): string {
  const { subject, body } = purchaseMailText(detail, companyName, template);
  const to = purchaseRecipient(detail) ?? "";
  return `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
