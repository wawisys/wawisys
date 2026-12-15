import { randomBytes } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { domains, jobs } from "../schema/index.js";

/* Eigene Domains der Händler. Alle Funktionen erwarten withTenant. */

export type Domain = typeof domains.$inferSelect;

export const DOMAIN_JOB = "domain_check";
/** Höchstens so viele Domains je Shop */
export const MAX_DOMAINS = 5;

export class DomainError extends Error {}

export async function listDomains(tx: Tx): Promise<Domain[]> {
  return tx.select().from(domains).orderBy(asc(domains.createdAt));
}

export async function getDomain(tx: Tx, id: string): Promise<Domain | null> {
  const [row] = await tx.select().from(domains).where(eq(domains.id, id));
  return row ?? null;
}

/** Prüfung einreihen (sofort oder später); der Worker prüft und reiht sich selbst neu ein */
export async function queueDomainCheck(
  tx: Tx,
  tenantId: string,
  domainId: string,
  delaySeconds = 0,
): Promise<void> {
  // Je Domain nur ein wartender Lauf – „Jetzt prüfen“ ersetzt den eingeplanten
  await tx
    .delete(jobs)
    .where(
      and(
        eq(jobs.type, DOMAIN_JOB),
        eq(jobs.status, "queued"),
        sql`${jobs.payload}->>'domainId' = ${domainId}`,
      ),
    );
  await tx.insert(jobs).values({
    tenantId,
    type: DOMAIN_JOB,
    status: "queued",
    payload: { domainId },
    runAfter: sql`now() + make_interval(secs => ${delaySeconds})`,
  });
}

/** Schon nachgewiesen bei irgendeinem Shop (SECURITY DEFINER, verrät nur ja/nein) */
export async function domainHostnameTaken(tx: Tx, hostname: string): Promise<boolean> {
  const rows = await tx.execute<{ taken: boolean }>(
    sql`select domain_hostname_taken(${hostname}) as taken`,
  );
  return Boolean(rows[0]?.taken);
}

export async function addDomain(
  tx: Tx,
  tenantId: string,
  shopId: string,
  hostname: string,
): Promise<Domain> {
  const existing = await listDomains(tx);
  if (existing.length >= MAX_DOMAINS) {
    throw new DomainError(`Höchstens ${MAX_DOMAINS} Domains je Shop.`);
  }
  // Nachgewiesen bei einem Shop (auch einem fremden, SECURITY DEFINER): vergeben. Ein bloßer
  // Eintrag einer anderen Firma blockiert dagegen nicht – wer zuerst per DNS nachweist, gewinnt.
  if (await domainHostnameTaken(tx, hostname))
    throw new DomainError("Diese Domain ist bereits mit einem Shop verbunden.");
  const [row] = await tx
    .insert(domains)
    .values({
      tenantId,
      shopId,
      hostname,
      verifyToken: `wawisys-${randomBytes(16).toString("hex")}`,
    })
    .onConflictDoNothing()
    .returning();
  // Eindeutig je Tenant: schon eingetragen
  if (!row) throw new DomainError("Diese Domain ist bereits eingetragen.");
  await queueDomainCheck(tx, tenantId, row.id);
  return row;
}

export async function deleteDomain(tx: Tx, id: string): Promise<Domain | null> {
  const [row] = await tx.delete(domains).where(eq(domains.id, id)).returning();
  return row ?? null;
}

export async function updateDomainCheck(
  tx: Tx,
  id: string,
  update: Partial<
    Pick<Domain, "dnsStatus" | "sslStatus" | "ingressId" | "verifiedAt" | "lastError" | "isPrimary">
  >,
): Promise<void> {
  await tx
    .update(domains)
    .set({ ...update, checkedAt: new Date() })
    .where(eq(domains.id, id));
}

/** Hauptadresse setzen; die übrigen verlieren sie. Nur Domains mit aktivem Zertifikat. */
export async function setPrimaryDomain(tx: Tx, id: string | null): Promise<boolean> {
  if (id) {
    const domain = await getDomain(tx, id);
    if (!domain || domain.sslStatus !== "active") return false;
  }
  await tx.update(domains).set({ isPrimary: false }).where(eq(domains.isPrimary, true));
  if (id) await tx.update(domains).set({ isPrimary: true }).where(eq(domains.id, id));
  return true;
}

/** Aktive Hauptadresse des Shops (Ziel der 301-Weiterleitung von der Subdomain) */
export async function primaryDomain(tx: Tx, shopId: string): Promise<string | null> {
  const [row] = await tx
    .select({ hostname: domains.hostname })
    .from(domains)
    .where(
      and(eq(domains.shopId, shopId), eq(domains.isPrimary, true), eq(domains.sslStatus, "active")),
    );
  return row?.hostname ?? null;
}

/**
 * „Jetzt prüfen“ nach dem Aufgeben: Status zurück auf ausstehend und die 72-Stunden-Frist neu
 * starten (sie zählt ab createdAt), dann sofort prüfen.
 */
export async function restartDomainCheck(tx: Tx, tenantId: string, id: string): Promise<void> {
  const domain = await getDomain(tx, id);
  if (!domain) return;
  if (domain.dnsStatus === "failed" || domain.sslStatus === "failed") {
    await tx
      .update(domains)
      .set({ dnsStatus: "pending", sslStatus: "pending", createdAt: new Date() })
      .where(eq(domains.id, id));
  }
  await queueDomainCheck(tx, tenantId, id);
}

/** Ohne Nachweis so lange, dann wird der Eintrag entfernt (Len, 26.10.) */
export const UNVERIFIED_DOMAIN_HOURS = 24;

/**
 * Unbestätigte Domains aller Tenants entfernen, die älter als `hours` sind (SECURITY DEFINER,
 * Worker). Sonst ließe sich eine fremde Domain durch bloßes Eintragen blockieren.
 */
export async function deleteUnverifiedDomains(
  db: Executor,
  hours = UNVERIFIED_DOMAIN_HOURS,
): Promise<number> {
  const result = await db.execute<{ n: number }>(
    sql`select delete_unverified_domains(${hours}) as n`,
  );
  return Number(result[0]?.n ?? 0);
}
