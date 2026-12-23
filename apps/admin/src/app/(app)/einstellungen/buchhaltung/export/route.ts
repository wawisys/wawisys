import { redirect } from "next/navigation";
import { z } from "zod";
import {
  buildDatevCsv,
  datevBookings,
  DatevError,
  datevFileName,
  encodeWindows1252,
  getAccountingSettings,
  invoicesInPeriod,
  periodProblem,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { invoicePdf } from "@/lib/invoices";
import { requirePermission } from "@/lib/session";
import { buildZip } from "@/lib/zip";
import type { ExportError } from "../errors";

/** Höchstens so viele PDFs in einem ZIP (Speicher und Antwortzeit) */
const MAX_ZIP = 2000;

const date = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
const query = z.object({
  von: date,
  bis: date,
  art: z.enum(["datev", "belege"]).default("datev"),
});

const back = (code: ExportError): never => redirect(`/einstellungen/buchhaltung?fehler=${code}`);

const download = (body: Uint8Array, type: string, name: string) =>
  new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

/** DATEV-Buchungsstapel (EXTF) eines Zeitraums, auf Wunsch mit allen Rechnungs-PDFs als ZIP */
export async function GET(request: Request) {
  const { tenant } = await requirePermission("reports:read");
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return back("zeitraum");
  const { von, bis, art } = parsed.data;
  const period = { from: von, to: bis };

  const { settings, invoices } = await withTenant(db, tenant.tenantId, async (tx) => {
    const settings = await getAccountingSettings(tx);
    return { settings, invoices: settings ? await invoicesInPeriod(tx, period) : [] };
  });
  if (!settings) return back("einstellungen");
  const problem = periodProblem(period, settings.fiscalYearStart);
  if (problem) return back(von > bis ? "zeitraum" : "wirtschaftsjahr");
  if (invoices.length === 0) return back("leer");

  let csv: Uint8Array;
  try {
    csv = encodeWindows1252(buildDatevCsv(datevBookings(invoices, settings), settings, period));
  } catch (error) {
    if (error instanceof DatevError) return back("konto");
    throw error;
  }
  const csvName = datevFileName(period);
  if (art === "datev") return download(csv, "text/csv; charset=windows-1252", csvName);

  if (invoices.length > MAX_ZIP) return back("zuviele");
  const entries = [{ name: csvName, data: csv }];
  for (const invoice of invoices) {
    entries.push({
      name:
        invoice.kind === "credit_note"
          ? `Gutschriften/Gutschrift-${invoice.displayNumber}.pdf`
          : `Rechnungen/Rechnung-${invoice.displayNumber}.pdf`,
      data: await invoicePdf(invoice),
    });
  }
  const zipName = csvName.replace("EXTF_Buchungsstapel", "Buchhaltung").replace(/\.csv$/, ".zip");
  return download(buildZip(entries), "application/zip", zipName);
}
