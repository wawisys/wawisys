import { and, desc, eq, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { jobs } from "../schema/index.js";

/* Hintergrund-Jobs. Lesen und Schreiben im Tenant-Kontext; claimJob läuft ohne (Worker). */

export type Job = typeof jobs.$inferSelect;

export async function createJob(
  tx: Tx,
  tenantId: string,
  job: {
    type: string;
    payload: Record<string, unknown>;
    status?: "draft" | "queued";
    userId?: string | null;
  },
): Promise<Job> {
  const [row] = await tx
    .insert(jobs)
    .values({
      tenantId,
      type: job.type,
      payload: job.payload,
      status: job.status ?? "draft",
      createdBy: job.userId ?? null,
    })
    .returning();
  return row!;
}

export async function getJob(tx: Tx, id: string): Promise<Job | null> {
  const [row] = await tx.select().from(jobs).where(eq(jobs.id, id));
  return row ?? null;
}

export async function listJobs(tx: Tx, type: string, limit = 10): Promise<Job[]> {
  return tx
    .select()
    .from(jobs)
    .where(eq(jobs.type, type))
    .orderBy(desc(jobs.createdAt))
    .limit(limit);
}

/** Entwurf freigeben (nur aus „draft“, damit ein Doppelklick nicht zweimal einreiht). */
export async function queueJob(
  tx: Tx,
  id: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const rows = await tx
    .update(jobs)
    .set({ status: "queued", payload })
    .where(and(eq(jobs.id, id), eq(jobs.status, "draft")))
    .returning({ id: jobs.id });
  return rows.length > 0;
}

export async function updateJobProgress(
  tx: Tx,
  id: string,
  progress: Record<string, unknown>,
): Promise<void> {
  await tx
    .update(jobs)
    .set({ progress, lockedAt: sql`now()` })
    .where(eq(jobs.id, id));
}

export async function finishJob(
  tx: Tx,
  id: string,
  outcome: { status: "done" | "failed"; result?: Record<string, unknown>; error?: string | null },
): Promise<void> {
  await tx
    .update(jobs)
    .set({
      status: outcome.status,
      result: outcome.result ?? null,
      error: outcome.error ?? null,
      finishedAt: sql`now()`,
    })
    .where(eq(jobs.id, id));
}

export async function deleteJob(tx: Tx, id: string): Promise<void> {
  await tx.delete(jobs).where(eq(jobs.id, id));
}

export interface ClaimedJob {
  id: string;
  tenantId: string;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
  createdBy: string | null;
}

/** Nächsten Job holen (über alle Tenants, SKIP LOCKED) – siehe claim_job() in Migration 0011. */
export async function claimJob(db: Executor, types: string[]): Promise<ClaimedJob | null> {
  const rows = await db.execute<{
    id: string;
    tenant_id: string;
    type: string;
    payload: Record<string, unknown>;
    attempts: number;
    created_by: string | null;
  }>(
    sql`select * from claim_job(ARRAY[${sql.join(
      types.map((t) => sql`${t}`),
      sql`, `,
    )}]::text[])`,
  );
  const row = rows[0];
  return row
    ? {
        id: row.id,
        tenantId: row.tenant_id,
        type: row.type,
        payload: row.payload,
        attempts: row.attempts,
        createdBy: row.created_by,
      }
    : null;
}
