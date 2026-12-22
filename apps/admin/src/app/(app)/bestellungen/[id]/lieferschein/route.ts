import { notFound } from "next/navigation";
import { packingPdf, pdfResponse } from "@/lib/packing";
import { requirePermission } from "@/lib/session";

/** Lieferschein als PDF (ohne Preise) – nur Bestellungen mit Versand, nicht storniert */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("orders:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const result = await packingPdf(tenant.tenantId, tenant.name, [id], "lieferscheine");
  if (!result) notFound();
  return pdfResponse(result.pdf, `Lieferschein-${result.numbers[0]}.pdf`);
}
