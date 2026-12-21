import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  finishJob,
  getImportSource,
  setArchivedFile,
  updateJobProgress,
  upsertArchivedDocuments,
  withTenant,
  type ArchiveKind,
  type ClaimedJob,
} from "@wawisys/db";
import { resolveInside } from "@wawisys/media";
import { db } from "../db";
import { openSource, SourceError } from "../importers";
import { archiveDir, STORAGE_ROOT } from "../storage";

/*
 * Archiv aus dem alten System (Phase I): Aufträge, Rechnungen und Gutschriften eines Zeitraums
 * aus weclapp bzw. plentyONE übernehmen, mit Original-PDF. Wiederholbar: Belege werden über die
 * Fremd-ID aktualisiert, vorhandene PDFs nicht noch einmal geladen.
 */

export const ARCHIVE_IMPORT_JOB = "archive_import";
const MAX_PDF = 20 * 1024 * 1024;
const MAX_LISTED = 100;

export interface ArchiveReport {
  provider: string;
  from: string;
  to: string;
  startedAt: string;
  finishedAt?: string;
  documents: Record<ArchiveKind, number>;
  pdfs: { stored: number; kept: number; missing: number; failed: number };
  errors: string[];
}

/** Dateiname aus der Fremd-ID, ohne Sonderzeichen (IDs der Quellen sind beliebige Texte) */
function fileName(kind: ArchiveKind, externalId: string): string {
  const hash = createHash("sha256").update(externalId).digest("hex").slice(0, 24);
  return `${kind}-${hash}.pdf`;
}

export async function runArchiveImport(job: ClaimedJob): Promise<void> {
  const { provider, from, to } = job.payload as { provider: string; from: string; to: string };
  const tenantId = job.tenantId;
  const report: ArchiveReport = {
    provider,
    from,
    to,
    startedAt: new Date().toISOString(),
    documents: { order: 0, invoice: 0, credit_note: 0 },
    pdfs: { stored: 0, kept: 0, missing: 0, failed: 0 },
    errors: [],
  };
  const fail = (message: string) => {
    if (report.errors.length < MAX_LISTED) report.errors.push(message);
  };
  const finish = () =>
    withTenant(db, tenantId, (tx) => {
      report.finishedAt = new Date().toISOString();
      return finishJob(tx, job.id, {
        status: "done",
        result: report as unknown as Record<string, unknown>,
      });
    });

  const source = await withTenant(db, tenantId, (tx) => getImportSource(tx, provider));
  if (!source) {
    fail(`Keine Verbindung zu ${provider}.`);
    return finish();
  }
  try {
    const session = await openSource(source);
    if (!session.archive) throw new SourceError("Diese Quelle bietet kein Archiv.");
    const dir = archiveDir(tenantId, provider);
    for await (const page of session.archive({ from, to })) {
      const saved = await withTenant(db, tenantId, (tx) =>
        upsertArchivedDocuments(tx, tenantId, page.documents),
      );
      for (const row of saved) {
        report.documents[row.kind]++;
        if (row.filePath) {
          report.pdfs.kept++;
          continue;
        }
        const doc = page.documents.find(
          (d) => d.kind === row.kind && d.externalId === row.externalId,
        )!;
        try {
          const pdf = await page.pdf(doc);
          if (!pdf) {
            report.pdfs.missing++;
            continue;
          }
          if (pdf.length > MAX_PDF || Buffer.from(pdf.subarray(0, 5)).toString() !== "%PDF-") {
            report.pdfs.failed++;
            fail(`${doc.number}: Die Quelle liefert keine gültige PDF.`);
            continue;
          }
          const relative = path.posix.join(dir, fileName(row.kind, row.externalId));
          const target = resolveInside(STORAGE_ROOT, relative);
          if (!target) throw new Error(`Ungültiger Archivpfad ${relative}`);
          await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, pdf);
          await withTenant(db, tenantId, (tx) => setArchivedFile(tx, row.id, relative));
          report.pdfs.stored++;
        } catch (error) {
          report.pdfs.failed++;
          fail(`${doc.number}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      await withTenant(db, tenantId, (tx) =>
        updateJobProgress(tx, job.id, {
          processed: Object.values(report.documents).reduce((a, b) => a + b, 0),
        }),
      );
    }
  } catch (error) {
    if (!(error instanceof SourceError)) console.error("[archiv]", error);
    fail(error instanceof Error ? error.message : String(error));
  }
  await finish();
}
