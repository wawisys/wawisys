"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  importSubscriptions,
  withTenant,
  type ImportProblem,
  type SubscriptionImportResult,
} from "@wawisys/db";
import {
  buildSubscriptions,
  detectSubscriptionSource,
  parseTable,
  ParseError,
  SUBSCRIPTION_FIELDS,
  suggestSubscriptionMapping,
  type SubscriptionField,
  type SubscriptionMapping,
  type SubscriptionSource,
} from "@wawisys/import";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/** Unter der Grenze für Server-Aktionen (3 MB, next.config.ts) */
const MAX_BYTES = 2.5 * 1024 * 1024;

const mappingSchema = z.partialRecord(
  z.enum(Object.keys(SUBSCRIPTION_FIELDS) as [SubscriptionField, ...SubscriptionField[]]),
  z.number().int().min(0).max(500),
);

export type UmzugResult =
  | {
      ok: true;
      done: boolean;
      filename: string;
      source: SubscriptionSource | null;
      headers: string[];
      sample: string[][];
      mapping: SubscriptionMapping;
      /** Pflichtspalte ohne Zuordnung – dann wird nichts geprüft */
      missing: string | null;
      /** Abos in der Datei (ohne beendete) */
      found: number;
      skipped: number;
      result: SubscriptionImportResult;
      /** Lese- und Prüffehler, die ersten 50 */
      problems: ImportProblem[];
      problemCount: number;
    }
  | { ok: false; error: string };

type Context = Awaited<ReturnType<typeof requirePermission>>;

async function run(
  { tenant, session }: Context,
  form: FormData,
  dryRun: boolean,
): Promise<UmzugResult> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, error: "Bitte eine CSV- oder Excel-Datei wählen." };
  if (file.size > MAX_BYTES) return { ok: false, error: "Die Datei ist größer als 2,5 MB." };
  let table;
  try {
    table = await parseTable(Buffer.from(await file.arrayBuffer()), file.name);
  } catch (error) {
    if (error instanceof ParseError) return { ok: false, error: error.message };
    throw error;
  }
  const raw = form.get("mapping");
  let mapping: SubscriptionMapping = suggestSubscriptionMapping(table.headers);
  if (typeof raw === "string" && raw) {
    let json: unknown = null;
    try {
      json = JSON.parse(raw);
    } catch {
      // ungültig – meldet die Prüfung darunter
    }
    const parsed = mappingSchema.safeParse(json);
    if (!parsed.success) return { ok: false, error: "Ungültige Zuordnung." };
    mapping = parsed.data;
  }
  const missing =
    mapping.id === undefined
      ? "Bitte die Spalte mit der Abo-Nummer zuordnen."
      : mapping.email === undefined
        ? "Bitte die E-Mail-Spalte zuordnen."
        : mapping.sku === undefined && mapping.product === undefined
          ? "Bitte die SKU- oder die Artikel-Spalte zuordnen."
          : null;

  const source = detectSubscriptionSource(table.headers);
  const built = missing
    ? { items: [], skipped: 0, problems: [] }
    : buildSubscriptions(table.rows, mapping, source);
  const write = !dryRun && !missing;
  const result = await withTenant(db, tenant.tenantId, (tx) =>
    importSubscriptions(tx, tenant.tenantId, built.items, {
      dryRun: !write,
      userId: session.user.id,
      notify: form.get("notify") === "on",
    }),
  );
  if (write) revalidatePath("/abos");
  const problems = [...built.problems, ...result.problems].sort((a, b) => a.row - b.row);
  return {
    ok: true,
    done: write,
    filename: file.name.slice(0, 120),
    source,
    headers: table.headers,
    sample: table.rows.slice(0, 3),
    mapping,
    missing,
    found: built.items.length,
    skipped: built.skipped,
    result,
    problems: problems.slice(0, 50),
    problemCount: problems.length,
  };
}

/** Probelauf: Datei lesen, Spalten vorschlagen, zählen – nichts wird gespeichert */
export async function previewUmzugAction(form: FormData): Promise<UmzugResult> {
  return run(await requirePermission("subscriptions:write"), form, true);
}

/** Abos anlegen; fehlerhafte werden übersprungen, schon übernommene bleiben unverändert */
export async function startUmzugAction(form: FormData): Promise<UmzugResult> {
  return run(await requirePermission("subscriptions:write"), form, false);
}
