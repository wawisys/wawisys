import { readFile, rm } from "node:fs/promises";
import {
  finishJob,
  importedReviewRefs,
  importReview,
  matchReviewProducts,
  productKeyLabel,
  updateJobProgress,
  withTenant,
  type ClaimedJob,
  type ImportProblem,
  type ReviewImage,
  type ReviewImportItem,
  type Tx,
} from "@wawisys/db";
import {
  buildReviews,
  parseTable,
  type ReviewImportMapping,
  type ReviewSource,
} from "@wawisys/import";
import {
  ImageError,
  MAX_UPLOAD_BYTES,
  removeImage,
  resolveInside,
  storeImage,
} from "@wawisys/media";
import { db } from "../db";
import { safeFetch } from "../safe-fetch";
import { STORAGE_ROOT } from "../storage";

export const REVIEW_IMPORT = "review_import";

/** Was im Job steht: hochgeladene Datei (relativ im Speicher), erkannte Quelle, Zuordnung */
export interface ReviewImportPayload {
  file: string;
  filename: string;
  headers: string[];
  rowCount: number;
  sample: string[][];
  source: ReviewSource | null;
  mapping?: ReviewImportMapping;
  /** Steht im Shop an jeder Bewertung: „Übernommen von …“ */
  importedFrom?: string;
}

export interface ReviewImportResult {
  rows: number;
  created: number;
  /** Schon früher übernommen – bleiben unverändert */
  existing: number;
  /** Ohne passenden Artikel */
  unmatched: number;
  /** Bei der Quelle im Papierkorb */
  skipped: number;
  failed: number;
  photos: { added: number; failed: number };
  problems: ImportProblem[];
}

/** Zählung für den Probelauf und die Liste der Artikel, die es nicht gibt */
export interface ReviewImportPlan {
  items: ReviewImportItem[];
  productIds: (string | null)[];
  existing: Set<string>;
  skipped: number;
  problems: ImportProblem[];
  /** Nicht zugeordnete Artikel mit Anzahl der Bewertungen, häufigste zuerst */
  unmatched: { key: string; count: number }[];
}

const PROVIDERS: Record<ReviewSource, string[]> = {
  judgeme: ["shopify"],
  shopify: ["shopify"],
  woocommerce: ["woocommerce"],
};

const MAX_REPORTED = 200;
const CHUNK = 1000;

/** Datei lesen, Artikel zuordnen, schon Übernommenes erkennen – speichert nichts */
export async function planReviewImport(
  tx: Tx,
  buffer: Buffer,
  payload: ReviewImportPayload,
  mapping: ReviewImportMapping,
): Promise<ReviewImportPlan> {
  const table = await parseTable(buffer, payload.filename);
  const built = buildReviews(table.rows, mapping, payload.source);
  const providers = payload.source ? PROVIDERS[payload.source] : [];
  const productIds: (string | null)[] = [];
  const existing = new Set<string>();
  for (let i = 0; i < built.items.length; i += CHUNK) {
    const chunk = built.items.slice(i, i + CHUNK);
    productIds.push(
      ...(await matchReviewProducts(
        tx,
        chunk.map((item) => item.product),
        providers,
      )),
    );
    for (const ref of await importedReviewRefs(
      tx,
      chunk.map((item) => item.ref),
    ))
      existing.add(ref);
  }
  const counts = new Map<string, number>();
  built.items.forEach((item, i) => {
    if (productIds[i]) return;
    const key = productKeyLabel(item.product);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return {
    items: built.items,
    productIds,
    existing,
    skipped: built.skipped,
    problems: built.problems,
    unmatched: [...counts]
      .map(([key, count]) => ({ key, count }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)),
  };
}

/**
 * Foto von der Adresse aus der Datei laden – wie beim Shop-Umzug: nur https, keine internen Ziele,
 * höchstens 10 MB. Weiterleitungen (CDNs) höchstens drei, jede Station wieder geprüft.
 */
async function downloadPhoto(raw: string): Promise<Buffer> {
  let url = new URL(raw);
  for (let hop = 0; hop < 4; hop++) {
    if (url.protocol !== "https:") throw new ImageError("Nur https-Adressen.");
    const res = await safeFetch(url, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    if (!res.ok) throw new ImageError(`Foto nicht ladbar (${res.status}).`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES)
      throw new ImageError("Foto größer als 10 MB.");
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > MAX_UPLOAD_BYTES) throw new ImageError("Foto größer als 10 MB.");
    return body;
  }
  throw new ImageError("Zu viele Weiterleitungen.");
}

/**
 * Bewertungs-Umzug abarbeiten: je Bewertung Fotos laden, dann in eigener Transaktion speichern.
 * Wiederholbar – schon übernommene Bewertungen (gleiche Import-Kennung) bleiben, wie sie sind.
 */
export async function runReviewImport(job: ClaimedJob): Promise<void> {
  const payload = job.payload as unknown as ReviewImportPayload;
  const path = resolveInside(STORAGE_ROOT, payload.file);
  if (!path || !payload.mapping || !payload.importedFrom)
    throw new Error("Importdatei oder Zuordnung fehlt.");
  const tenantId = job.tenantId;
  const mapping = payload.mapping;
  const plan = await withTenant(db, tenantId, async (tx) =>
    planReviewImport(tx, await readFile(path), payload, mapping),
  );

  const result: ReviewImportResult = {
    rows: payload.rowCount,
    created: 0,
    existing: 0,
    unmatched: 0,
    skipped: plan.skipped,
    failed: 0,
    photos: { added: 0, failed: 0 },
    problems: [...plan.problems],
  };
  const total = plan.items.length;
  let lastReport = 0;
  for (const [index, item] of plan.items.entries()) {
    const productId = plan.productIds[index];
    if (!productId) {
      result.unmatched++;
      result.problems.push({
        row: item.row,
        message: `Artikel „${productKeyLabel(item.product)}“ nicht gefunden.`,
      });
    } else if (plan.existing.has(item.ref)) {
      result.existing++;
    } else {
      const images: ReviewImage[] = [];
      for (const url of item.pictures) {
        try {
          const image = await storeImage(
            STORAGE_ROOT,
            `reviews/${tenantId}/${productId}`,
            await downloadPhoto(url),
          );
          images.push({
            basePath: image.basePath,
            widths: image.widths,
            width: image.width,
            height: image.height,
          });
        } catch (error) {
          result.photos.failed++;
          result.problems.push({
            row: item.row,
            message: `Foto übersprungen: ${error instanceof ImageError ? error.message : "nicht ladbar"}`,
          });
        }
      }
      try {
        const outcome = await withTenant(db, tenantId, (tx) =>
          importReview(tx, tenantId, productId, item, payload.importedFrom!, images),
        );
        if (outcome === "created") {
          result.created++;
          result.photos.added += images.length;
        } else {
          await Promise.all(images.map((i) => removeImage(STORAGE_ROOT, i).catch(() => {})));
          if (outcome === "exists") result.existing++;
          else {
            result.failed++;
            result.problems.push({
              row: item.row,
              message: "Diese Adresse hat den Artikel hier schon bewertet.",
            });
          }
        }
      } catch (error) {
        await Promise.all(images.map((i) => removeImage(STORAGE_ROOT, i).catch(() => {})));
        result.failed++;
        result.problems.push({
          row: item.row,
          message: error instanceof Error ? error.message : "Fehler beim Speichern.",
        });
      }
    }
    // Fortschritt höchstens zweimal pro Sekunde schreiben
    if (Date.now() - lastReport > 500 || index === total - 1) {
      lastReport = Date.now();
      await withTenant(db, tenantId, (tx) =>
        updateJobProgress(tx, job.id, {
          done: index + 1,
          total,
          created: result.created,
          existing: result.existing,
          failed: result.failed + result.unmatched,
        }),
      );
    }
  }

  result.problems.sort((a, b) => a.row - b.row);
  result.problems = result.problems.slice(0, MAX_REPORTED);
  await withTenant(db, tenantId, (tx) =>
    finishJob(tx, job.id, { status: "done", result: result as unknown as Record<string, unknown> }),
  );
  await rm(path, { force: true });
}
