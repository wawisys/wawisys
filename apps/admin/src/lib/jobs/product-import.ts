import { readFile, rm } from "node:fs/promises";
import { finishJob, schema, updateJobProgress, withTenant, type ClaimedJob } from "@wawisys/db";
import { resolveInside } from "@wawisys/media";
import { applyGroup, buildGroups, parseTable, type Mapping, type RowError } from "@wawisys/import";
import { db } from "../db";
import { STORAGE_ROOT } from "../storage";

export const PRODUCT_IMPORT = "product_import";

/** Was im Job steht: hochgeladene Datei (relativ im Speicher) und die Spalten-Zuordnung. */
export interface ProductImportPayload {
  file: string;
  filename: string;
  headers: string[];
  rowCount: number;
  sample: string[][];
  mapping?: Mapping;
}

export interface ProductImportResult {
  created: number;
  updated: number;
  failed: number;
  rows: number;
  errors: RowError[];
  /** Neu angelegte Lieferanten (Lieferanten-Spalten, K5) */
  suppliersCreated?: number;
}

const MAX_REPORTED_ERRORS = 200;

/**
 * Artikel-Import abarbeiten. Jede Artikelgruppe in eigener Transaktion: Fehler betreffen nur
 * diese Gruppe. Der Import ist wiederholbar (Abgleich per SKU, Bestand als Zielwert) – bricht
 * der Prozess ab, holt claim_job() ihn nach 15 Minuten erneut und das Ergebnis ist dasselbe.
 */
export async function runProductImport(job: ClaimedJob): Promise<void> {
  const payload = job.payload as unknown as ProductImportPayload;
  const path = resolveInside(STORAGE_ROOT, payload.file);
  if (!path || !payload.mapping) throw new Error("Importdatei oder Zuordnung fehlt.");
  const table = await parseTable(await readFile(path), payload.filename);
  const built = buildGroups(table.headers, table.rows, payload.mapping);

  const [tenant] = await withTenant(db, job.tenantId, (tx) =>
    tx.select({ taxMode: schema.tenants.taxMode }).from(schema.tenants),
  );
  const ctx = {
    tenantId: job.tenantId,
    smallBusiness: tenant?.taxMode === "small_business",
    userId: job.createdBy,
    filename: payload.filename,
  };

  const result: ProductImportResult = {
    created: 0,
    updated: 0,
    failed: 0,
    rows: table.rows.length,
    errors: [...built.errors],
    suppliersCreated: 0,
  };
  const total = built.groups.length;
  let lastReport = 0;
  for (const [index, group] of built.groups.entries()) {
    try {
      const { outcome, suppliersCreated } = await withTenant(db, job.tenantId, (tx) =>
        applyGroup(tx, group, ctx),
      );
      result[outcome]++;
      result.suppliersCreated = (result.suppliersCreated ?? 0) + suppliersCreated;
    } catch (error) {
      result.failed++;
      result.errors.push({
        line: group.line,
        message: `„${group.key}“: ${error instanceof Error ? error.message : "Fehler"}`,
      });
    }
    // Fortschritt höchstens zweimal pro Sekunde schreiben
    if (Date.now() - lastReport > 500 || index === total - 1) {
      lastReport = Date.now();
      await withTenant(db, job.tenantId, (tx) =>
        updateJobProgress(tx, job.id, {
          done: index + 1,
          total,
          created: result.created,
          updated: result.updated,
          failed: result.failed,
        }),
      );
    }
  }

  result.errors.sort((a, b) => a.line - b.line);
  result.errors = result.errors.slice(0, MAX_REPORTED_ERRORS);
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, { status: "done", result: result as unknown as Record<string, unknown> }),
  );
  await rm(path, { force: true });
}
