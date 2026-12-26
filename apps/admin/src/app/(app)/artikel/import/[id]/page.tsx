import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getJob, withTenant } from "@wawisys/db";
import { suggestMapping } from "@wawisys/import/fields";
import { Alert, Badge, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import {
  PRODUCT_IMPORT,
  type ProductImportPayload,
  type ProductImportResult,
} from "@/lib/jobs/product-import";
import { requirePermission } from "@/lib/session";
import { STATUS } from "../status";
import { AutoRefresh } from "@/components/auto-refresh";
import { MappingForm } from "./mapping-form";

export const metadata: Metadata = { title: "Import" };

export default async function ImportJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const job = await withTenant(db, tenant.tenantId, (tx) => getJob(tx, id.data));
  if (!job || job.type !== PRODUCT_IMPORT) notFound();
  const payload = job.payload as unknown as ProductImportPayload;
  const status = STATUS[job.status];
  const progress = job.progress as {
    done?: number;
    total?: number;
    created?: number;
    updated?: number;
    failed?: number;
  };
  const result = job.result as unknown as ProductImportResult | null;

  return (
    <>
      <PageHeader title={payload.filename}>
        <Badge tone={status.tone}>{status.label}</Badge>
      </PageHeader>

      {job.status === "draft" ? (
        <MappingForm
          jobId={job.id}
          headers={payload.headers}
          sample={payload.sample}
          rowCount={payload.rowCount}
          initial={suggestMapping(payload.headers)}
        />
      ) : null}

      {job.status === "queued" || job.status === "running" ? (
        <Card className="space-y-3">
          <AutoRefresh />
          <p className="font-medium">
            {job.status === "queued" ? "Wartet auf den Start …" : "Import läuft …"}
          </p>
          <div
            className="h-3 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={progress.total ?? 0}
            aria-valuenow={progress.done ?? 0}
          >
            <div
              className="h-full bg-brand transition-all"
              style={{
                width: `${progress.total ? Math.round(((progress.done ?? 0) / progress.total) * 100) : 0}%`,
              }}
            />
          </div>
          <p className="font-mono text-sm text-muted">
            {progress.done ?? 0} / {progress.total ?? "?"} Artikel · neu {progress.created ?? 0} ·
            aktualisiert {progress.updated ?? 0} · Fehler {progress.failed ?? 0}
          </p>
          <p className="text-sm text-muted">
            Du kannst die Seite verlassen – der Import läuft weiter.
          </p>
        </Card>
      ) : null}

      {job.status === "done" && result ? (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Neu angelegt", result.created],
              ["Aktualisiert", result.updated],
              ["Zeilen", result.rows],
              ["Fehler", result.errors.length],
            ].map(([label, value]) => (
              <Card key={label} className="p-4 sm:p-4">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="font-mono text-2xl font-semibold">{value}</dd>
              </Card>
            ))}
          </dl>
          {result.suppliersCreated ? (
            <Alert tone="info">
              {result.suppliersCreated === 1
                ? "1 Lieferant wurde neu angelegt"
                : `${result.suppliersCreated} Lieferanten wurden neu angelegt`}{" "}
              – Mail und Anschrift unter{" "}
              <Link href="/einkauf/lieferanten" className="underline">
                Einkauf → Lieferanten
              </Link>{" "}
              nachtragen.
            </Alert>
          ) : null}
          {result.errors.length > 0 ? (
            <Card className="space-y-2">
              <h2 className="font-medium">Übersprungen</h2>
              <ul className="max-h-96 space-y-1 overflow-y-auto text-sm">
                {result.errors.map((e, i) => (
                  <li key={i}>
                    <span className="font-mono text-muted">Zeile {e.line}:</span> {e.message}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted">
                Fehler in der Datei korrigieren und dieselbe Datei erneut importieren – schon
                importierte Artikel werden nur aktualisiert.
              </p>
            </Card>
          ) : (
            <Alert tone="success">Alle Zeilen importiert.</Alert>
          )}
          <Link href="/artikel" className={buttonClass("primary")}>
            Zu den Artikeln
          </Link>
        </div>
      ) : null}

      {job.status === "failed" ? (
        <Alert tone="danger">Der Import ist abgebrochen: {job.error ?? "unbekannter Fehler"}</Alert>
      ) : null}
    </>
  );
}
