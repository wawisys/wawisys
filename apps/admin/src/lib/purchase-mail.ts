import { purchaseNumber, type PurchaseOrderDetail } from "@wawisys/db";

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
export function orderMail(detail: PurchaseOrderDetail, companyName: string): string {
  const { subject, body } = orderMailText(detail, companyName);
  const to = detail.supplier.email ?? "";
  return `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
