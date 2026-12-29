import { and, asc, desc, eq, gte, isNull, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { appInstallations, consentLog, consentSettings } from "../schema/index.js";

/*
 * App „Cookie-Banner“ (@wawisys/consent). Die Konfiguration bleibt hier rohes JSON – geprüft und
 * mit Standardwerten ergänzt wird sie mit dem Zod-Schema von @wawisys/consent (parseConsentConfig).
 * Alle Funktionen außer purgeConsentLog erwarten withTenant.
 */

export const CONSENT_APP_ID = "cookie-banner";

export type ConsentLogEntry = typeof consentLog.$inferSelect;

export async function getConsentSettings(tx: Tx): Promise<Record<string, unknown> | null> {
  const [row] = await tx.select({ config: consentSettings.config }).from(consentSettings);
  return row?.config ?? null;
}

export async function saveConsentSettings(
  tx: Tx,
  tenantId: string,
  config: Record<string, unknown>,
  userId: string | null,
): Promise<void> {
  await tx
    .insert(consentSettings)
    .values({ tenantId, config, updatedBy: userId })
    .onConflictDoUpdate({
      target: consentSettings.tenantId,
      set: { config, updatedAt: new Date(), updatedBy: userId },
    });
}

/** Für den Shop: Konfiguration nur, wenn die App installiert ist – sonst null (kein Banner) */
export async function activeConsentSettings(tx: Tx): Promise<Record<string, unknown> | null> {
  const [installed] = await tx
    .select({ id: appInstallations.id })
    .from(appInstallations)
    .where(and(eq(appInstallations.appId, CONSENT_APP_ID), isNull(appInstallations.uninstalledAt)))
    .limit(1);
  if (!installed) return null;
  return (await getConsentSettings(tx)) ?? {};
}

export async function insertConsentLog(
  tx: Tx,
  row: Omit<typeof consentLog.$inferInsert, "id" | "createdAt">,
): Promise<void> {
  await tx.insert(consentLog).values(row);
}

export async function listConsentLog(
  tx: Tx,
  options: { limit?: number; offset?: number } = {},
): Promise<ConsentLogEntry[]> {
  // ID als Zweitschlüssel: gleicher Zeitpunkt darf beim Blättern keine Einträge verschieben
  return tx
    .select()
    .from(consentLog)
    .orderBy(desc(consentLog.createdAt), asc(consentLog.id))
    .limit(Math.min(options.limit ?? 100, 5000))
    .offset(options.offset ?? 0);
}

/** Anteil akzeptiert / abgelehnt / eigene Auswahl der letzten N Tage */
export async function consentStats(tx: Tx, days = 30) {
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await tx
    .select({ method: consentLog.method, n: sql<number>`count(*)::int` })
    .from(consentLog)
    .where(gte(consentLog.createdAt, since))
    .groupBy(consentLog.method);
  const total = rows.reduce((sum, r) => sum + Number(r.n), 0);
  const count = (method: string) => Number(rows.find((r) => r.method === method)?.n ?? 0);
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  return {
    days,
    total,
    accept: { n: count("accept"), pct: pct(count("accept")) },
    reject: { n: count("reject"), pct: pct(count("reject")) },
    custom: { n: count("custom"), pct: pct(count("custom")) },
  };
}

/** Worker: Einträge nach der Aufbewahrungsfrist der jeweiligen Firma löschen (SECURITY DEFINER) */
export async function purgeConsentLog(db: Executor): Promise<number> {
  const result = await db.execute<{ purge_consent_log: number }>(sql`select purge_consent_log()`);
  return Number(result[0]?.purge_consent_log ?? 0);
}
