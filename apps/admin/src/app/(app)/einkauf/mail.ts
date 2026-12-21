import { purchaseNumber, type PurchaseOrderDetail } from "@wawisys/db";

/**
 * Bestellung als E-Mail-Text (mailto:) – wawisys verschickt nichts selbst an den Lieferanten,
 * die Mail geht aus dem eigenen Postfach. Preise stehen nicht drin: sie gelten laut Lieferant.
 */
export function orderMail(detail: PurchaseOrderDetail, companyName: string): string {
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
    "Bitte bestätigen Sie uns die Bestellung und den Liefertermin.",
    "",
    "Viele Grüße",
    companyName,
  ].join("\n");
  const to = supplier.email ?? "";
  return `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
