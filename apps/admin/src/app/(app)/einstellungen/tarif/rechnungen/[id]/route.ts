import { notFound } from "next/navigation";
import { getBillingInvoice, withTenant } from "@wawisys/db";
import { billingInvoiceFileName, billingInvoicePdf } from "@/lib/billing-invoices";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";

/** Rechnung bzw. Gutschrift von wawisys zum Tarif (T3) als PDF – nur Inhaber, eigene Firma (RLS) */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (env.SELF_HOSTED) notFound();
  const { tenant } = await requirePermission("billing:write");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const invoice = await withTenant(db, tenant.tenantId, (tx) => getBillingInvoice(tx, id));
  if (!invoice) notFound();
  const pdf = await billingInvoicePdf(invoice);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${billingInvoiceFileName(invoice)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
