import { notFound } from "next/navigation";
import { dunningPdf } from "@/lib/dunning";
import { pdfResponse } from "@/lib/packing";
import { requirePermission } from "@/lib/session";

/** Mahnung als PDF (Phase O2) – entsteht aus der gespeicherten Mahnung immer gleich */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; notice: string }> },
) {
  const { tenant } = await requirePermission("orders:read");
  const { id, notice } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f-]{36}$/.test(notice)) notFound();
  const result = await dunningPdf(tenant.tenantId, notice, tenant.name);
  if (!result || result.letter.notice.orderId !== id) notFound();
  return pdfResponse(result.pdf, result.fileName);
}
