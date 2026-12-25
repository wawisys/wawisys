import { packingSender, stockValueReport, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { stockValueCsv, stockValueDay, stockValueFileName, stockValuePdf } from "@/lib/stock-value";

/** Lagerwert zum Stichtag als CSV (Download) oder PDF – wer den Einkauf sehen darf */
export async function GET(request: Request) {
  const { tenant } = await requirePermission("purchasing:read");
  const url = new URL(request.url);
  const { day, error } = stockValueDay(url.searchParams.get("tag") ?? undefined);
  if (error) return new Response(error, { status: 400 });
  const format = url.searchParams.get("format") === "pdf" ? "pdf" : "csv";
  const { report, sender } = await withTenant(db, tenant.tenantId, async (tx) => ({
    report: await stockValueReport(tx, day),
    sender: await packingSender(tx, tenant.name),
  }));
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (format === "pdf")
    return new Response(new Uint8Array(await stockValuePdf(sender, report)), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${stockValueFileName(day, "pdf")}"`,
      },
    });
  return new Response(stockValueCsv(report), {
    headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${stockValueFileName(day, "csv")}"`,
    },
  });
}
