import type { Metadata } from "next";
import Link from "next/link";
import { listJobs, withTenant } from "@wawisys/db";
import { Badge, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { PRODUCT_IMPORT, type ProductImportPayload } from "@/lib/jobs/product-import";
import { requirePermission } from "@/lib/session";
import { STATUS } from "./status";
import { ImportUpload } from "@/components/import-upload";

export const metadata: Metadata = { title: "Artikel importieren" };

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

export default async function ImportPage() {
  const { tenant } = await requirePermission("products:write");
  const jobs = await withTenant(db, tenant.tenantId, (tx) => listJobs(tx, PRODUCT_IMPORT, 15));
  return (
    <>
      <PageHeader title="Artikel importieren" />
      <div className="space-y-6">
        <Card className="space-y-3">
          <p className="text-sm">
            Lade eine CSV- oder Excel-Datei hoch – z. B. einen Export aus Shopify, WooCommerce oder
            eine eigene Tabelle. Im nächsten Schritt ordnest du die Spalten zu und siehst im
            Probelauf, was passiert, bevor etwas gespeichert wird.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Gleiche SKU = Variante wird aktualisiert, nicht doppelt angelegt.</li>
            <li>
              Zeilen mit gleichem Titel (oder gleicher Gruppe) werden ein Artikel mit Varianten.
            </li>
            <li>Bestand wird als Korrektur ins Lagerjournal gebucht.</li>
          </ul>
          <ImportUpload />
        </Card>

        {jobs.length > 0 ? (
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {jobs.map((job) => {
                const payload = job.payload as unknown as ProductImportPayload;
                const status = STATUS[job.status];
                return (
                  <li key={job.id}>
                    <Link
                      href={`/artikel/import/${job.id}`}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2"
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
