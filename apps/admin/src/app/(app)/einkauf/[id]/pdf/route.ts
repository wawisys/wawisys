import { notFound } from "next/navigation";
import { purchaseOrderPdf } from "@/lib/purchase-orders";
import { requirePermission } from "@/lib/session";

/** Bestellung beim Lieferanten als PDF – wer den Einkauf sehen darf, eigene Firma (RLS) */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("purchasing:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const result = await purchaseOrderPdf(tenant.tenantId, tenant.name, id);
  if (!result) notFound();
  return new Response(new Uint8Array(result.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${result.fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
