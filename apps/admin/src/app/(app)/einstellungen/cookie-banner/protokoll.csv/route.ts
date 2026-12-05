import { consentLogToCsv } from "@wawisys/consent/server";
import { can, listConsentLog, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getTenantContext } from "@/lib/session";

/** Protokoll der Einwilligungen als CSV (Nachweis nach Art. 7 Abs. 1 DSGVO), settings:write */
export async function GET() {
  const context = await getTenantContext();
  if (!context || !can(context.tenant.role, "settings:write")) {
    return new Response("Nicht erlaubt", { status: 403 });
  }
  const rows = await withTenant(db, context.tenant.tenantId, (tx) =>
    listConsentLog(tx, { limit: 5000 }),
  );
  return new Response(consentLogToCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="cookie-einwilligungen.csv"',
      "Cache-Control": "no-store",
    },
  });
}
