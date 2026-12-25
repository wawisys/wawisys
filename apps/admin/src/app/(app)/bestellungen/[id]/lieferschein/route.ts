import { notFound } from "next/navigation";
import { packingPdf, pdfResponse } from "@/lib/packing";
import { requirePermission } from "@/lib/session";

const UUID = /^[0-9a-f-]{36}$/;

/**
 * Lieferschein als PDF (ohne Preise) – nur Bestellungen mit Versand, nicht storniert.
 * ?sendung=<id> zeigt den Lieferschein einer Teilsendung (Versand ausbauen).
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("orders:read");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const shipmentId = new URL(request.url).searchParams.get("sendung") ?? undefined;
  if (shipmentId && !UUID.test(shipmentId)) notFound();
  const result = await packingPdf(tenant.tenantId, tenant.name, [id], "lieferscheine", {
    shipmentId,
  });
  if (!result) notFound();
  return pdfResponse(result.pdf, `Lieferschein-${result.numbers[0]}.pdf`);
}
