import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  defaultAccountingSettings,
  getAccountingSettings,
  REVENUE_ACCOUNTS,
  withTenant,
} from "@wawisys/db";
import { Alert, Button, buttonClass, Card, Field, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requireTenant } from "@/lib/session";
import { EXPORT_ERRORS, type ExportError } from "./errors";
import { AccountingForm } from "./settings-form";

export const metadata: Metadata = { title: "Buchhaltung" };

/** Vormonat in Berliner Zeit als JJJJ-MM-TT */
function lastMonth(now = new Date()): { from: string; to: string } {
  const [y, m] = now
    .toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })
    .split("-")
    .map(Number) as [number, number];
  const year = m === 1 ? y - 1 : y;
  const month = m === 1 ? 12 : m - 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${last}` };
}

/**
 * Buchhaltung (Sprint H2): DATEV-Buchungsstapel und Belege für den Steuerberater herunterladen
 * (`reports:read`), Angaben dafür pflegen (`settings:write`).
 */
export default async function AccountingPage({
  searchParams,
}: {
  searchParams: Promise<{ fehler?: string }>;
}) {
  const context = await requireTenant();
  const mayExport = allowed(context, "reports:read");
  const maySettings = allowed(context, "settings:write");
  if (!mayExport && !maySettings) redirect("/");
  const settings = await withTenant(db, context.tenant.tenantId, (tx) => getAccountingSettings(tx));
  const { fehler } = await searchParams;
  const error = fehler && fehler in EXPORT_ERRORS ? EXPORT_ERRORS[fehler as ExportError] : null;
  const period = lastMonth();
  const base = settings ?? defaultAccountingSettings();

  return (
    <>
      <PageHeader title="Buchhaltung" />
      <div className="space-y-6">
        <p className="text-sm text-muted">
          Rechnungen als DATEV-Buchungsstapel für den Steuerberater: je Rechnung und Steuersatz eine
          Buchung vom Debitor an das Erlöskonto, mit der Rechnungsnummer als Beleg. Dazu die
          Rechnungs-PDFs als ZIP. Testrechnungen sind nicht dabei.
        </p>

        {mayExport ? (
          <Card className="space-y-4">
            <h2 className="font-medium">Export</h2>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            {settings ? (
              <form action="/einstellungen/buchhaltung/export" method="get" className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Von" htmlFor="von">
                    <Input id="von" name="von" type="date" required defaultValue={period.from} />
                  </Field>
                  <Field label="Bis" htmlFor="bis">
                    <Input id="bis" name="bis" type="date" required defaultValue={period.to} />
                  </Field>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" name="art" value="datev">
                    DATEV-Buchungsstapel (CSV)
                  </Button>
                  <Button type="submit" name="art" value="belege" variant="secondary">
                    Mit Rechnungs-PDFs (ZIP)
                  </Button>
                </div>
                <p className="text-sm text-muted">
                  Vorgewählt ist der Vormonat. Ein Stapel darf nicht über das Wirtschaftsjahr
                  hinausgehen.
                </p>
              </form>
            ) : (
              <p className="text-sm text-muted">
                {maySettings
                  ? "Trag unten zuerst Berater- und Mandantennummer ein."
                  : "Die Angaben für DATEV fehlen noch – das kann der Inhaber unter Buchhaltung eintragen."}
              </p>
            )}
          </Card>
        ) : null}

        {allowed(context, "purchasing:read") ? (
          <Card className="space-y-3">
            <h2 className="font-medium">Lagerwert zum Stichtag</h2>
            <p className="text-sm text-muted">
              Für die Inventur: Bestand je Artikel und Lager an einem Tag, bewertet mit dem
              Einkaufspreis netto – als CSV oder PDF für den Steuerberater. Den Einkauf bucht der
              Steuerberater aus den Rechnungen der Lieferanten, deshalb steht er nicht im
              DATEV-Stapel.
            </p>
            <Link href="/einkauf/lagerwert" className={buttonClass("secondary")}>
              Lagerwert öffnen
            </Link>
          </Card>
        ) : null}

        {maySettings ? (
          <Card className="space-y-4">
            <h2 className="font-medium">Angaben für DATEV</h2>
            <AccountingForm
              suggestions={REVENUE_ACCOUNTS}
              values={{
                consultantNumber: settings ? String(settings.consultantNumber) : "",
                clientNumber: settings ? String(settings.clientNumber) : "",
                chart: base.chart,
                accountLength: base.accountLength,
                fiscalYearStart: base.fiscalYearStart,
                debtorMode: base.debtorMode,
                collectiveDebtor: String(base.collectiveDebtor),
                revenue: Object.fromEntries(
                  Object.entries(base.revenueAccounts).map(([k, v]) => [k, String(v)]),
                ),
              }}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}
