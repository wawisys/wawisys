import { notFound } from "next/navigation";
import { getCreditNote, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { invoicePdf } from "@/lib/invoices";
import { requirePermission } from "@/lib/session";

/** Gutschrift (C8) als PDF mit eingebetteter E-Rechnung – nur angemeldet, eigene Firma (RLS) */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; creditId: string }> },
) {
  const { tenant } = await requirePermission("orders:read");
  const { id, creditId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f-]{36}$/.test(creditId)) notFound();
  const note = await withTenant(db, tenant.tenantId, (tx) => getCreditNote(tx, creditId));
  if (!note || note.orderId !== id) notFound();
  const pdf = await invoicePdf(note);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Gutschrift-${note.displayNumber}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
