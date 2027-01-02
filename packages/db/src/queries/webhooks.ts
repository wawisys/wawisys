import { randomUUID } from "node:crypto";
import { and, arrayContains, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import type { AppEventType } from "../custom-app-rules.js";
import { jobs, webhookEndpoints } from "../schema/index.js";

/*
 * Webhooks: Ereignisse werden in der Transaktion der Änderung als Jobs eingereiht (Outbox) –
 * rollt die Änderung zurück, wird auch nichts gemeldet; gelingt sie, geht keine Meldung verloren.
 * Zugestellt wird vom Worker (apps/admin/src/lib/jobs/webhook.ts).
 */

export const WEBHOOK_EVENTS = {
  "product.updated": "Artikel angelegt oder geändert",
  "product.deleted": "Artikel gelöscht",
  "stock.changed": "Bestand gebucht",
  "customer.updated": "Kunde angelegt oder geändert",
  "order.created": "Neue Bestellung",
  "order.paid": "Bestellung bezahlt",
  "order.partially_shipped": "Teil einer Bestellung versendet (Teillieferung)",
  "order.shipped": "Bestellung versendet",
  "order.cancelled": "Bestellung storniert",
  "subscription.created": "Abo abgeschlossen",
  "subscription.updated": "Abo geändert (Lieferung, Termin, Inhalt, Fortsetzung, Ende)",
  "subscription.paused": "Abo pausiert",
  "subscription.cancelled": "Abo gekündigt",
  "subscription.payment_failed": "Abo-Zahlung fehlgeschlagen",
  "review.created": "Neue Bewertung (bestätigt, auch wenn sie noch geprüft wird)",
  "review.published": "Bewertung im Shop veröffentlicht",
  "question.created": "Neue Kundenfrage zu einem Artikel (bestätigt)",
  "question.answered": "Kundenfrage beantwortet",
} as const;

export type WebhookEvent = keyof typeof WEBHOOK_EVENTS;
export const WEBHOOK_JOB = "webhook";

export function isWebhookEvent(value: string): value is WebhookEvent {
  return Object.hasOwn(WEBHOOK_EVENTS, value);
}

export type WebhookEndpoint = typeof webhookEndpoints.$inferSelect;

export interface WebhookPayload {
  endpointId: string;
  attempt: number;
  event: {
    id: string;
    type: WebhookEvent | AppEventType | "ping";
    createdAt: string;
    data: Record<string, unknown>;
  };
}

/** Vom Händler angelegte Ziele – die der eigenen Apps (F1) gehören zur App und fehlen hier */
export async function listWebhookEndpoints(tx: Tx): Promise<WebhookEndpoint[]> {
  return tx
    .select()
    .from(webhookEndpoints)
    .where(isNull(webhookEndpoints.customAppInstallationId))
    .orderBy(desc(webhookEndpoints.createdAt));
}

export async function getWebhookEndpoint(tx: Tx, id: string): Promise<WebhookEndpoint | null> {
  const [row] = await tx.select().from(webhookEndpoints).where(eq(webhookEndpoints.id, id));
  return row ?? null;
}

export async function createWebhookEndpoint(
  tx: Tx,
  tenantId: string,
  input: { url: string; events: WebhookEvent[]; secretEncrypted: string },
): Promise<WebhookEndpoint> {
  const [row] = await tx
    .insert(webhookEndpoints)
    .values({ tenantId, ...input })
    .returning();
  return row!;
}

/** Nur eigene Ziele: Ziele von Apps (F1) gehören zur Verbindung und enden mit ihr */
const ownEndpoint = (id: string) =>
  and(eq(webhookEndpoints.id, id), isNull(webhookEndpoints.customAppInstallationId));

export async function setWebhookActive(tx: Tx, id: string, active: boolean): Promise<void> {
  await tx.update(webhookEndpoints).set({ active }).where(ownEndpoint(id));
}

export async function deleteWebhookEndpoint(tx: Tx, id: string): Promise<void> {
  await tx.delete(webhookEndpoints).where(ownEndpoint(id));
}

/** Ziel einer entfernten App aufräumen, nachdem sie davon erfahren hat (Worker) */
export async function deleteAppEndpoint(tx: Tx, id: string): Promise<void> {
  await tx
    .delete(webhookEndpoints)
    .where(and(eq(webhookEndpoints.id, id), isNotNull(webhookEndpoints.customAppInstallationId)));
}

export async function recordWebhookAttempt(tx: Tx, id: string, status: string): Promise<void> {
  await tx
    .update(webhookEndpoints)
    .set({ lastStatus: status.slice(0, 200), lastAttemptAt: sql`now()` })
    .where(eq(webhookEndpoints.id, id));
}

function webhookJob(tenantId: string, payload: WebhookPayload, delaySeconds = 0) {
  return {
    tenantId,
    type: WEBHOOK_JOB,
    status: "queued" as const,
    payload: payload as unknown as Record<string, unknown>,
    runAfter: sql`now() + make_interval(secs => ${delaySeconds})`,
  };
}

/**
 * Ereignis für alle aktiven Ziele einreihen, die es abonniert haben. `data` darf eine Funktion
 * sein – sie läuft nur, wenn jemand zuhört (null = nichts melden).
 */
export async function enqueueEvent(
  tx: Tx,
  tenantId: string,
  type: WebhookEvent | AppEventType,
  payload: Record<string, unknown> | (() => Promise<Record<string, unknown> | null>),
  /** Nur an die Ziele dieser Installation einer eigenen App (F1) */
  only?: { installationId: string },
): Promise<number> {
  const targets = await tx
    .select({ id: webhookEndpoints.id })
    .from(webhookEndpoints)
    .where(
      and(
        eq(webhookEndpoints.active, true),
        arrayContains(webhookEndpoints.events, [type]),
        only ? eq(webhookEndpoints.customAppInstallationId, only.installationId) : undefined,
      ),
    );
  if (targets.length === 0) return 0;
  const data = typeof payload === "function" ? await payload() : payload;
  if (!data) return 0;
  const event = { id: randomUUID(), type, createdAt: new Date().toISOString(), data };
  await tx
    .insert(jobs)
    .values(targets.map((t) => webhookJob(tenantId, { endpointId: t.id, attempt: 1, event })));
  return targets.length;
}

/** Testmeldung an ein einzelnes Ziel. */
export async function enqueuePing(tx: Tx, tenantId: string, endpointId: string): Promise<void> {
  const [endpoint] = await tx
    .select({ id: webhookEndpoints.id })
    .from(webhookEndpoints)
    .where(ownEndpoint(endpointId));
  if (!endpoint) return;
  const event = {
    id: randomUUID(),
    type: "ping" as const,
    createdAt: new Date().toISOString(),
    data: { message: "Test von wawisys" },
  };
  await tx.insert(jobs).values(webhookJob(tenantId, { endpointId, attempt: 1, event }));
}

/** Erneuter Versuch nach `delaySeconds` (gleiche Ereignis-ID, damit Empfänger doppelte erkennen). */
export async function enqueueWebhookRetry(
  tx: Tx,
  tenantId: string,
  payload: WebhookPayload,
  delaySeconds: number,
): Promise<void> {
  await tx
    .insert(jobs)
    .values(webhookJob(tenantId, { ...payload, attempt: payload.attempt + 1 }, delaySeconds));
}
