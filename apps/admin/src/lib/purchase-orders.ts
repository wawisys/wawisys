import {
  getPurchaseOrder,
  listWarehouses,
  markPurchaseSent,
  packingSender,
  PurchaseError,
  reorderConfig,
  withTenant,
  type PackingSender,
  type PurchaseOrderDetail,
  type Tx,
} from "@wawisys/db";
import { purchaseMailText, purchaseRecipient } from "./purchase-mail";
import { db } from "./db";
import { escapeHtml, sendMail } from "./mail";
import { purchaseFileName, renderPurchaseOrder, type PurchaseAddress } from "./purchase-pdf";

/*
 * Bestellung beim Lieferanten als PDF und Versand aus wawisys (Einkauf ausbauen). Die Mail geht
 * von der wawisys-Adresse im Namen der Firma; Antworten gehen an die Firmenadresse, die auch eine
 * Kopie bekommt.
 */

async function deliverTo(
  tx: Tx,
  tenantId: string,
  detail: PurchaseOrderDetail,
  sender: PackingSender,
): Promise<PurchaseAddress> {
  const warehouses = await listWarehouses(tx, tenantId);
  const target =
    warehouses.find((w) => w.id === detail.order.warehouseId) ??
    warehouses.find((w) => w.isDefault);
  if (target && target.street && target.city)
    return {
      name: sender.name,
      street: target.street,
      postalCode: target.postalCode,
      city: target.city,
      country: target.country,
    };
  return {
    name: sender.name,
    street: sender.street ?? "",
    postalCode: sender.postalCode ?? "",
    city: sender.city ?? "",
    country: sender.country ?? "DE",
  };
}

async function load(tx: Tx, tenantId: string, tenantName: string, id: string) {
  const detail = await getPurchaseOrder(tx, id);
  if (!detail) return null;
  const sender = await packingSender(tx, tenantName);
  return { detail, sender, deliver: await deliverTo(tx, tenantId, detail, sender) };
}

async function render(
  detail: PurchaseOrderDetail,
  sender: PackingSender,
  deliver: PurchaseAddress,
): Promise<Uint8Array> {
  const { order, supplier, lines } = detail;
  return renderPurchaseOrder(sender, {
    number: order.number,
    date: order.orderedAt ?? new Date(),
    expectedAt: order.expectedAt,
    note: order.note,
    showPrices: order.showPrices,
    supplier,
    deliverTo: deliver,
    lines: lines.map((l) => ({
      sku: l.sku,
      supplierSku: l.supplierSku,
      title: l.title,
      quantity: l.quantity,
      price: l.price,
    })),
  });
}

/** PDF einer Bestellung; null, wenn es sie nicht gibt */
export async function purchaseOrderPdf(
  tenantId: string,
  tenantName: string,
  id: string,
): Promise<{ pdf: Uint8Array; fileName: string } | null> {
  const data = await withTenant(db, tenantId, (tx) => load(tx, tenantId, tenantName, id));
  if (!data) return null;
  return {
    pdf: await render(data.detail, data.sender, data.deliver),
    fileName: purchaseFileName(data.detail.order.number),
  };
}

/**
 * Bestellung mit PDF an den Lieferanten schicken; ein Entwurf gilt danach als bestellt.
 * Gibt die Empfängeradresse zurück. Fehler mit deutscher Meldung als PurchaseError.
 */
export async function sendPurchaseOrder(
  tenantId: string,
  tenantName: string,
  id: string,
): Promise<string> {
  const data = await withTenant(db, tenantId, (tx) => load(tx, tenantId, tenantName, id));
  if (!data) throw new PurchaseError("Bestellung nicht gefunden.");
  const { detail, sender, deliver } = data;
  const { order, lines } = detail;
  const to = purchaseRecipient(detail);
  if (order.status === "done" || order.status === "cancelled")
    throw new PurchaseError("Die Bestellung ist abgeschlossen.");
  if (!to) throw new PurchaseError("Beim Lieferanten fehlt die E-Mail-Adresse für Bestellungen.");
  if (lines.length === 0) throw new PurchaseError("Die Bestellung hat noch keine Positionen.");

  // Erst den Status setzen (Liefertermin aus der Lieferzeit), damit das PDF ihn schon zeigt;
  // scheitert der Versand, rollt die Transaktion zurück
  await withTenant(db, tenantId, async (tx) => {
    await markPurchaseSent(tx, id, to);
    const fresh = await getPurchaseOrder(tx, id);
    const pdf = await render(fresh!, sender, deliver);
    const { subject, body } = purchaseMailText(fresh!, sender.name, await reorderConfig(tx), {
      attachment: true,
    });
    await sendMail({
      to,
      cc: sender.email ?? undefined,
      replyTo: sender.email ?? undefined,
      fromName: sender.name,
      // Die Vorlage des Nachbestellens bringt ihren Betreff ganz mit
      subject: order.origin === "reorder" ? subject : `${subject} – ${sender.name}`,
      text: body,
      html: body
        .split("\n\n")
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
        .join("\n"),
      attachments: [
        {
          filename: purchaseFileName(order.number),
          content: pdf,
          contentType: "application/pdf",
        },
      ],
    });
  });
  return to;
}
