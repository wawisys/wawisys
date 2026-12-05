import { z } from "zod";
import { isProviderError, labelPdf } from "@/lib/labels";
import { allowed, getTenantContext } from "@/lib/session";

/** Etikett als PDF zum Drucken – nur für Leute mit dem Recht „versenden“ */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; labelId: string }> },
) {
  const context = await getTenantContext();
  if (!context) return new Response("Nicht angemeldet.", { status: 401 });
  if (!allowed(context, "orders:ship")) return new Response("Keine Berechtigung.", { status: 403 });
  const { id, labelId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(labelId).success)
    return new Response("Nicht gefunden.", { status: 404 });
  try {
    const found = await labelPdf(context.tenant.tenantId, labelId);
    if (!found || found.label.orderId !== id)
      return new Response("Nicht gefunden.", { status: 404 });
    return new Response(new Uint8Array(found.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="etikett-${found.label.trackingNumber ?? found.label.id}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (isProviderError(error)) return new Response(error.message, { status: 502 });
    throw error;
  }
}
