import { packingOrders, packingSender, withTenant } from "@wawisys/db";
import { db } from "./db";
import { renderDeliveryNotes, renderPickList } from "./packing-pdf";

export type PackingKind = "lieferscheine" | "packliste";

/**
 * PDF zu den Bestellungen (RLS: nur die eigene Firma); null, wenn keine davon zu packen ist.
 * Mit shipmentId der Lieferschein einer Teilsendung (Versand ausbauen).
 */
export async function packingPdf(
  tenantId: string,
  fallbackName: string,
  ids: string[],
  kind: PackingKind,
  options: { shipmentId?: string } = {},
): Promise<{ pdf: Uint8Array; numbers: number[] } | null> {
  const { sender, orders } = await withTenant(db, tenantId, async (tx) => ({
    sender: await packingSender(tx, fallbackName),
    orders: await packingOrders(tx, ids, options),
  }));
  if (orders.length === 0) return null;
  const pdf =
    kind === "packliste"
      ? await renderPickList(sender, orders)
      : await renderDeliveryNotes(sender, orders);
  return { pdf, numbers: orders.map((o) => o.number) };
}

export function pdfResponse(pdf: Uint8Array, fileName: string): Response {
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
