import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { countRedirects, getImportSource, listJobs, listRedirects, withTenant } from "@wawisys/db";
import { Alert, Badge, Button, Card } from "@wawisys/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { billbeeAvailable, isProvider, PROVIDERS, type Provider } from "@/lib/importers";
import { ARCHIVE_IMPORT_JOB } from "@/lib/jobs/archive-import";
import { SHOP_IMPORT_JOB, type ImportReport } from "@/lib/jobs/shop-import";
import { requirePermission } from "@/lib/session";
import { disconnectSourceAction, startImportJobAction } from "../actions";
import { ConnectForm, SettingsForm } from "./forms";
import { Instructions, Report } from "../source-parts";
import { ArchiveCard } from "../archive-card";

type Params = {
  params: Promise<{ anbieter: string }>;
  searchParams?: Promise<{ archiv?: string }>;
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { anbieter } = await params;
  return { title: isProvider(anbieter) ? `Umzug von ${PROVIDERS[anbieter].label}` : "Umzug" };
}

export default async function UmzugSourcePage({ params, searchParams }: Params) {
  const { tenant } = await requirePermission("import:run");
  const { anbieter } = await params;
  if (!isProvider(anbieter)) notFound();
  const provider: Provider = anbieter;
  const label = PROVIDERS[provider].label;
  const wawi = PROVIDERS[provider].kind === "wawi";
  const { source, job, archiveJob, redirects, redirectCount } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => ({
      source: await getImportSource(tx, provider),
      job: (await listJobs(tx, SHOP_IMPORT_JOB, 1))[0] ?? null,
      archiveJob: (await listJobs(tx, ARCHIVE_IMPORT_JOB, 1))[0] ?? null,
      redirects: await listRedirects(tx, 20),
      redirectCount: await countRedirects(tx),
    }),
  );
  const running = Boolean(job && (job.status === "queued" || job.status === "running"));
  const archiveRunning = Boolean(
    archiveJob && (archiveJob.status === "queued" || archiveJob.status === "running"),
  );
  const archiveProvider = provider === "weclapp" || provider === "plenty" ? provider : null;
  const archiveError =
    (await searchParams)?.archiv === "zeitraum" ? "Das Ende liegt vor dem Anfang." : null;
  const jobProvider = (job?.payload as { provider?: string } | undefined)?.provider;
  const report = source?.lastReport as ImportReport | null | undefined;
  const progress = job?.progress as { processed?: number; total?: number } | null;

  return (
    <>
      <PageHeader title={`Umzug von ${label}`} />
      {running || archiveRunning ? <AutoRefresh intervalMs={3000} /> : null}
      <div className="space-y-6">
        <p className="text-sm text-muted">
          {wawi
            ? `Übernimmt Artikel mit Varianten, Bildern und Bestand, Kategorien und Kunden aus ${label} – nur lesend, dort ändert sich nichts. ${archiveProvider ? "Aufträge und Rechnungen kommen auf Wunsch als Archiv mit." : `Belege und Bestellungen bleiben in ${label}.`}${PROVIDERS[provider].redirects ? " Adressen eines bisherigen Shops leiten danach dauerhaft auf die neuen Seiten." : ""}`
            : `Übernimmt Artikel mit Varianten, Bildern und Bestand, Kategorien und Kunden aus deinem ${label}-Shop – nur lesend, dort ändert sich nichts. Alte Adressen leiten danach dauerhaft auf die neuen Seiten. Bestellungen bleiben im alten System.`}
        </p>

        {!source ? (
          <Card className="space-y-4">
            <h2 className="font-medium">1. {label} verbinden</h2>
            <Instructions provider={provider} />
            {provider === "billbee" && !billbeeAvailable() ? (
              <Alert>
                Die Billbee-Anbindung wird gerade bei Billbee freigeschaltet (wawisys braucht dafür
                einen Entwicklerschlüssel). Bis dahin hilft der CSV-Export aus Billbee mit dem
                CSV-Import unter Artikel.
              </Alert>
            ) : (
              <ConnectForm provider={provider} />
            )}
          </Card>
        ) : (
          <>
            <Card className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-medium">{source.shopName ?? source.shopDomain}</h2>
                <Badge tone="brand">Verbunden</Badge>
              </div>
              <p className="font-mono text-sm text-muted">{source.shopDomain}</p>
              <form action={disconnectSourceAction}>
                <input type="hidden" name="provider" value={provider} />
                <ConfirmButton
                  variant="secondary"
                  question={`Verbindung zu ${label} trennen? Übernommene Daten bleiben.`}
                >
                  Trennen
                </ConfirmButton>
              </form>
            </Card>

            <Card className="space-y-4">
              <h2 className="font-medium">2. Einstellungen</h2>
              <SettingsForm provider={provider} {...source.settings} />
            </Card>

            <Card className="space-y-4">
              <h2 className="font-medium">3. Probelauf und Import</h2>
              <p className="text-sm text-muted">
                Der Probelauf liest alles und zeigt, was passieren würde, ohne etwas zu schreiben.
                Der Import ist wiederholbar: ein zweiter Lauf bringt Artikel und Bestand auf den
                neuesten Stand (Abgleich bis zum Umzugstag), ohne etwas doppelt anzulegen.
              </p>
              {running && jobProvider !== provider ? (
                <p role="status" className="text-sm font-medium">
                  Gerade läuft ein Umzug aus einer anderen Quelle – bitte warten.
                </p>
              ) : running ? (
                <p role="status" className="text-sm font-medium">
                  {(job!.payload as { mode: string }).mode === "import" ? "Import" : "Probelauf"}{" "}
                  läuft …
                  {progress?.total
                    ? ` ${progress.processed ?? 0} von ${progress.total} Artikeln`
                    : ""}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <form action={startImportJobAction}>
                    <input type="hidden" name="provider" value={provider} />
                    <input type="hidden" name="mode" value="dryrun" />
                    <Button type="submit" variant="secondary">
                      Probelauf
                    </Button>
                  </form>
                  <form action={startImportJobAction}>
                    <input type="hidden" name="provider" value={provider} />
                    <input type="hidden" name="mode" value="import" />
                    <ConfirmButton question="Import starten? Artikel, Bilder und Kunden werden übernommen bzw. aktualisiert.">
                      {report?.mode === "import" ? "Erneut abgleichen" : "Import starten"}
                    </ConfirmButton>
                  </form>
                </div>
              )}
              {report ? (
                <div className="space-y-2 border-t border-border pt-4">
                  <p className="text-sm font-medium">
                    {report.mode === "dryrun" ? "Letzter Probelauf" : "Letzter Import"}
                    {report.finishedAt
                      ? ` vom ${new Date(report.finishedAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" })}`
                      : " (läuft)"}
                  </p>
                  <Report report={report} />
                </div>
              ) : null}
            </Card>

            {archiveProvider ? (
              <ArchiveCard
                provider={archiveProvider}
                label={label}
                job={
                  (archiveJob?.payload as { provider?: string } | undefined)?.provider === provider
                    ? archiveJob
                    : null
                }
                error={archiveError}
              />
            ) : null}

            {!PROVIDERS[provider].redirects ? null : (
              <Card className="space-y-3">
                <h2 className="font-medium">4. Umzug</h2>
                <p className="text-sm text-muted">
                  {redirectCount} Weiterleitungen alter Adressen sind aktiv. Zum Umzug: kurz vorher
                  erneut abgleichen, dann deine Domain unter{" "}
                  <Link href="/einstellungen/domains" className="font-medium text-brand underline">
                    Domains
                  </Link>{" "}
                  verbinden und den A-Record umstellen.
                </p>
                {redirects.length ? (
                  <ul className="space-y-1 font-mono text-xs text-muted">
                    {redirects.map((r) => (
                      <li key={r.id}>
                        {r.fromPath} → {r.toPath}
                      </li>
                    ))}
                    {redirectCount > redirects.length ? (
                      <li>… und {redirectCount - redirects.length} weitere</li>
                    ) : null}
                  </ul>
                ) : null}
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}
