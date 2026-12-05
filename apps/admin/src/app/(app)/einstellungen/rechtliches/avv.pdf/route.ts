import { can, schema, withTenant } from "@wawisys/db";
import { renderAvvPdf } from "@/lib/avv-pdf";
import { db } from "@/lib/db";
import { getTenantContext } from "@/lib/session";

/** AVV als PDF mit den Firmendaten des Händlers – nur Inhaber (billing:write) */
export async function GET() {
  const context = await getTenantContext();
  if (!context || !can(context.tenant.role, "billing:write")) {
    return new Response("Nicht erlaubt", { status: 403 });
  }
  const [company] = await withTenant(db, context.tenant.tenantId, (tx) =>
    tx.select().from(schema.companyProfiles),
  );
  const pdf = await renderAvvPdf({
    name: company?.legalName || context.tenant.name,
    address: [company?.street ?? "", `${company?.postalCode ?? ""} ${company?.city ?? ""}`.trim()],
  });
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="wawisys-avv.pdf"',
      "Cache-Control": "no-store",
    },
  });
}
