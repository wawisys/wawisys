import { notFound } from "next/navigation";
import { findInvoice, invoicePdf } from "@/lib/invoices";
import { requirePermission } from "@/lib/session";

/** Rechnung als PDF (nur angemeldet, nur die eigene Firma – RLS) */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("orders:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const invoice = await findInvoice(tenant.tenantId, id);
  if (!invoice) notFound();
  const pdf = await invoicePdf(invoice);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Rechnung-${invoice.displayNumber}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
