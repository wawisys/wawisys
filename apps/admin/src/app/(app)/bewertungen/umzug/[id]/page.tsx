import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getJob, withTenant } from "@wawisys/db";
import { REVIEW_SOURCES, suggestReviewMapping } from "@wawisys/import/review-fields";
import { Alert, Badge, buttonClass, Card } from "@wawisys/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import {
  REVIEW_IMPORT,
  type ReviewImportPayload,
  type ReviewImportResult,
} from "@/lib/jobs/review-import";
import { requirePermission } from "@/lib/session";
import { STATUS } from "../../../artikel/import/status";
import { ReviewMappingForm } from "./mapping-form";

export const metadata: Metadata = { title: "Bewertungen umziehen" };

export default async function ReviewImportJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("reviews:write");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const job = await withTenant(db, tenant.tenantId, (tx) => getJob(tx, id.data));
  if (!job || job.type !== REVIEW_IMPORT) notFound();
  const payload = job.payload as unknown as ReviewImportPayload;
  const status = STATUS[job.status];
  const progress = job.progress as {
    done?: number;
    total?: number;
    created?: number;
    existing?: number;
    failed?: number;
  };
  const result = job.result as unknown as ReviewImportResult | null;

  return (
    <>
      <PageHeader title={payload.filename}>
        <Badge tone={status.tone}>{status.label}</Badge>
      </PageHeader>

      {job.status === "draft" ? (
        <ReviewMappingForm
          jobId={job.id}
          headers={payload.headers}
          sample={payload.sample}
          rowCount={payload.rowCount}
          source={payload.source ? REVIEW_SOURCES[payload.source] : null}
          initial={suggestReviewMapping(payload.headers)}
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
            {progress.done ?? 0} / {progress.total ?? "?"} Bewertungen · neu {progress.created ?? 0}{" "}
            · schon da {progress.existing ?? 0} · übersprungen {progress.failed ?? 0}
          </p>
          <p className="text-sm text-muted">
            Fotos werden einzeln geladen, das dauert etwas. Du kannst die Seite verlassen – der
            Import läuft weiter.
          </p>
        </Card>
      ) : null}

      {job.status === "done" && result ? (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Übernommen", result.created],
              ["Schon da", result.existing],
              ["Fotos", result.photos.added],
              ["Übersprungen", result.unmatched + result.failed],
            ].map(([label, value]) => (
              <Card key={label} className="p-4 sm:p-4">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="font-mono text-2xl font-semibold">{value}</dd>
              </Card>
            ))}
          </dl>
          {result.problems.length > 0 ? (
            <Card className="space-y-2">
              <h2 className="font-medium">Hinweise</h2>
              <ul className="max-h-96 space-y-1 overflow-y-auto text-sm">
                {result.problems.map((p, i) => (
                  <li key={i}>
                    <span className="font-mono text-muted">Zeile {p.row}:</span> {p.message}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted">
                Fehlende Artikel anlegen (oder die SKU ergänzen) und dieselbe Datei erneut
                importieren – schon übernommene Bewertungen bleiben, wie sie sind.
              </p>
            </Card>
          ) : (
            <Alert tone="success">Alle Bewertungen übernommen.</Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Link href="/bewertungen" className={buttonClass("primary")}>
              Zu den Bewertungen
            </Link>
            <Link href="/bewertungen/umzug" className={buttonClass("secondary")}>
              Weitere Datei
            </Link>
          </div>
        </div>
      ) : null}

      {job.status === "failed" ? (
        <Alert tone="danger">Der Import ist abgebrochen: {job.error ?? "unbekannter Fehler"}</Alert>
      ) : null}
    </>
  );
}
