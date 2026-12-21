import { notFound } from "next/navigation";
import { buildCiiXml } from "@wawisys/db";
import { findInvoice } from "@/lib/invoices";
import { requirePermission } from "@/lib/session";

/**
 * Rechnung als XRechnung 3.0 (CII-Syntax) für öffentliche Auftraggeber und Firmen, die reines XML
 * wollen. Entsteht aus den eingefrorenen Rechnungsdaten, geht also auch für ältere Rechnungen.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("orders:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const invoice = await findInvoice(tenant.tenantId, id);
  if (!invoice) notFound();
  return new Response(buildCiiXml(invoice, "xrechnung"), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="XRechnung-${invoice.displayNumber}.xml"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
