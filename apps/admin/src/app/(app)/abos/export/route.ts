import { exportSubscriptions, SUBSCRIPTION_STATUSES, withTenant } from "@wawisys/db";
import { describeSchedule } from "@wawisys/db/subscriptions";
import { toCsv } from "@/lib/csv";
import { db } from "@/lib/db";
import { allowed, getTenantContext } from "@/lib/session";

/**
 * Abo-Liste als CSV für Excel (Sprint S5), mit denselben Filtern wie die Liste. Enthält
 * personenbezogene Daten – nur mit Abo-Recht und dem Recht zum Kundenexport.
 */
export async function GET(request: Request) {
  const context = await getTenantContext();
  if (!context) return new Response("Nicht angemeldet.", { status: 401 });
  if (!allowed(context, "subscriptions:read") || !allowed(context, "customers:export"))
    return new Response("Keine Berechtigung.", { status: 403 });
  const params = new URL(request.url).searchParams;
  const status = SUBSCRIPTION_STATUSES.find((s) => s === params.get("status"));
  const rows = await withTenant(db, context.tenant.tenantId, (tx) =>
    exportSubscriptions(tx, {
      q: params.get("q")?.slice(0, 100) || undefined,
      status,
      planId: /^[0-9a-f-]{36}$/.test(params.get("plan") ?? "") ? params.get("plan")! : undefined,
      review: params.get("pruefen") === "1",
    }),
  );
  const date = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
  const csv = toCsv([
    [
      "Abo",
      "Status",
      "Name",
      "E-Mail",
      "Plan",
      "Intervall",
      "Inhalt",
      "Nächste Lieferung",
      "Lieferungen",
      "Zahlweise",
      "Abgeschlossen",
      "Lieferadresse",
    ],
    ...rows.map(({ row, contract }) => {
      const a = contract.shippingAddress;
      return [
        row.number,
        row.status,
        row.name,
        row.email,
        row.planName,
        describeSchedule(contract.terms),
        row.items,
        date(row.nextAt),
        row.deliveries,
        row.paymentMode === "charge" ? "Abbuchung" : "Rechnung",
        date(contract.startedAt),
        [a.name, a.street, `${a.postalCode} ${a.city}`, a.country].filter(Boolean).join(", "),
      ];
    }),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="abos-${date(new Date())}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
