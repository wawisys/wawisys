import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { listJobs, withTenant } from "@wawisys/db";
import { Badge, buttonClass, Card } from "@wawisys/ui";
import { ImportUpload } from "@/components/import-upload";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { REVIEW_IMPORT, type ReviewImportPayload } from "@/lib/jobs/review-import";
import { requirePermission } from "@/lib/session";
import { STATUS } from "../../artikel/import/status";

export const metadata: Metadata = { title: "Bewertungen umziehen" };

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

export default async function ReviewMovePage() {
  const { tenant } = await requirePermission("reviews:write");
  const jobs = await withTenant(db, tenant.tenantId, (tx) => listJobs(tx, REVIEW_IMPORT, 15));
  return (
    <>
      <PageHeader title="Bewertungen umziehen">
        <Link href="/bewertungen" className={buttonClass("secondary")}>
          Zu den Bewertungen
        </Link>
      </PageHeader>
      <div className="space-y-6">
        <Card className="space-y-3">
          <h2 className="font-medium">Importieren</h2>
          <p className="text-sm">
            Lade den CSV-Export aus Judge.me, Shopify Product Reviews oder WooCommerce hoch. Im
            nächsten Schritt prüfst du die Spalten und siehst im Probelauf, welche Artikel fehlen –
            bevor etwas gespeichert wird.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>
              Artikel werden über die alte Artikel-Nummer (nach einem Shop-Umzug), die SKU oder den
              Handle gefunden.
            </li>
            <li>
              Datum, Status und deine Antworten bleiben erhalten; Fotos werden von ihren Adressen
              geladen.
            </li>
            <li>
              Im Shop steht an jeder Bewertung „Übernommen von …“. „Verifizierter Kauf“ nur, wenn
              die Quelle das mitliefert.
            </li>
            <li>Dieselbe Datei noch einmal hochladen legt nichts doppelt an.</li>
          </ul>
          <ImportUpload endpoint="/api/review-import" target="/bewertungen/umzug" />
        </Card>

        <Card className="space-y-3">
          <h2 className="font-medium">Exportieren</h2>
          <p className="text-sm text-muted">
            Alle Bewertungen als CSV im Judge.me-Format, mit E-Mail-Adressen, Antworten und
            Foto-Adressen.
          </p>
          <a href="/bewertungen/export" className={buttonClass("secondary")}>
            <Download aria-hidden className="size-4" />
            CSV herunterladen
          </a>
        </Card>

        {jobs.length > 0 ? (
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {jobs.map((job) => {
                const payload = job.payload as unknown as ReviewImportPayload;
                const status = STATUS[job.status];
                return (
                  <li key={job.id}>
                    <Link
                      href={`/bewertungen/umzug/${job.id}`}
                      className="flex min-h-11 items-center gap-3 px-4 py-3 hover:bg-surface-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{payload.filename}</p>
                        <p className="text-sm text-muted">
                          {dateFormat.format(job.createdAt)} · {payload.rowCount} Zeilen
                        </p>
                      </div>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
