import { exportNewsletterSubscribers, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { allowed, getTenantContext } from "@/lib/session";

/** Bestätigte Newsletter-Abonnenten als CSV (W4), z. B. für ein Versandwerkzeug */
export async function GET() {
  const context = await getTenantContext();
  if (!context) return new Response("Nicht angemeldet.", { status: 401 });
  if (!allowed(context, "customers:export"))
    return new Response("Keine Berechtigung.", { status: 403 });
  const rows = await withTenant(db, context.tenant.tenantId, (tx) =>
    exportNewsletterSubscribers(tx),
  );
  const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
  const csv = toCsv([
    ["E-Mail", "Angemeldet am", "Bestätigt am"],
    ...rows.map((r) => [r.email, day(r.createdAt), day(r.confirmedAt)]),
  ]);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="newsletter-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
