import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  importRefs,
  importSources,
  migrationPlans,
  redirects,
  type ImportSettings,
} from "../schema/index.js";

/* Umzug aus anderen Shopsystemen. Alle Funktionen erwarten withTenant. */

export type ImportSource = typeof importSources.$inferSelect;
export type Redirect = typeof redirects.$inferSelect;
export type MigrationPlan = typeof migrationPlans.$inferSelect;

export async function getImportSource(tx: Tx, provider: string): Promise<ImportSource | null> {
  const [row] = await tx.select().from(importSources).where(eq(importSources.provider, provider));
  return row ?? null;
}

export async function saveImportSource(
  tx: Tx,
  tenantId: string,
  input: { provider: string; shopDomain: string; secretEncrypted: string; shopName: string | null },
): Promise<ImportSource> {
  const [row] = await tx
    .insert(importSources)
    .values({ tenantId, ...input })
    .onConflictDoUpdate({
      target: [importSources.tenantId, importSources.provider],
      set: {
        shopDomain: input.shopDomain,
        secretEncrypted: input.secretEncrypted,
        shopName: input.shopName,
        updatedAt: sql`now()`,
      },
    })
    .returning();
  return row!;
}

export async function updateImportSource(
  tx: Tx,
  id: string,
  update: Partial<Pick<ImportSource, "settings" | "lastReport" | "lastRunAt" | "shopName">>,
): Promise<void> {
  await tx
    .update(importSources)
    .set({ ...update, updatedAt: sql`now()` })
    .where(eq(importSources.id, id));
}

export async function deleteImportSource(tx: Tx, provider: string): Promise<void> {
  await tx.delete(importSources).where(eq(importSources.provider, provider));
}

export const DEFAULT_IMPORT_SETTINGS: ImportSettings = {
  defaultTaxRate: 19,
  taxByType: {},
  importCustomers: true,
};

// ---------------------------------------------------------------- Zuordnungen

export async function findImportRef(
  tx: Tx,
  provider: string,
  kind: string,
  externalId: string,
): Promise<string | null> {
  const [row] = await tx
    .select({ id: importRefs.internalId })
    .from(importRefs)
    .where(
      and(
        eq(importRefs.provider, provider),
        eq(importRefs.kind, kind),
        eq(importRefs.externalId, externalId),
      ),
    );
  return row?.id ?? null;
}

export async function saveImportRef(
  tx: Tx,
  tenantId: string,
  ref: { provider: string; kind: string; externalId: string; internalId: string },
): Promise<void> {
  await tx
    .insert(importRefs)
    .values({ tenantId, ...ref })
    .onConflictDoUpdate({
      target: [importRefs.tenantId, importRefs.provider, importRefs.kind, importRefs.externalId],
      set: { internalId: ref.internalId },
    });
}

// ---------------------------------------------------------------- Weiterleitungen

/** Pfad vereinheitlichen: klein, ohne Query, ohne Schrägstrich am Ende */
export function normalizeRedirectPath(path: string): string {
  const clean = path.split(/[?#]/)[0]!.trim().toLowerCase().replace(/\/+$/, "");
  return clean.startsWith("/") ? clean || "/" : `/${clean}`;
}

export async function saveRedirect(
  tx: Tx,
  tenantId: string,
  input: { fromPath: string; toPath: string; source: string },
): Promise<void> {
  const fromPath = normalizeRedirectPath(input.fromPath);
  if (fromPath === normalizeRedirectPath(input.toPath)) return;
  await tx
    .insert(redirects)
    .values({ tenantId, fromPath, toPath: input.toPath, source: input.source })
    .onConflictDoUpdate({
      target: [redirects.tenantId, redirects.fromPath],
      set: { toPath: input.toPath, source: input.source },
    });
}

export async function findRedirect(tx: Tx, path: string): Promise<string | null> {
  const [row] = await tx
    .select({ toPath: redirects.toPath })
    .from(redirects)
    .where(eq(redirects.fromPath, normalizeRedirectPath(path)));
  return row?.toPath ?? null;
}

export async function listRedirects(tx: Tx, limit = 500): Promise<Redirect[]> {
  return tx.select().from(redirects).orderBy(asc(redirects.fromPath)).limit(limit);
}

export async function countRedirects(tx: Tx): Promise<number> {
  const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(redirects);
  return row?.n ?? 0;
}

/** Stand des Umzugs-Assistenten (U4); null = noch nicht begonnen */
export async function getMigrationPlan(tx: Tx): Promise<MigrationPlan | null> {
  const [row] = await tx.select().from(migrationPlans);
  return row ?? null;
}

/** Anlegen oder ändern; nicht genannte Felder bleiben */
export async function saveMigrationPlan(
  tx: Tx,
  tenantId: string,
  patch: Partial<
    Pick<MigrationPlan, "provider" | "designChoice" | "contentSkipped" | "previewConfirmedAt">
  >,
): Promise<MigrationPlan> {
  const [row] = await tx
    .insert(migrationPlans)
    .values({ tenantId, ...patch })
    .onConflictDoUpdate({
      target: migrationPlans.tenantId,
      set: { ...patch, updatedAt: sql`now()` },
    })
    .returning();
  return row!;
}

/** Assistent neu beginnen – übernommene Daten und Verbindungen bleiben */
export async function resetMigrationPlan(tx: Tx): Promise<void> {
  await tx.delete(migrationPlans);
}
