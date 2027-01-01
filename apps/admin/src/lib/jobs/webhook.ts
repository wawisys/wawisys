import {
  APP_EVENTS,
  deleteAppEndpoint,
  enqueueWebhookRetry,
  finishJob,
  getWebhookEndpoint,
  recordWebhookAttempt,
  withTenant,
  type ClaimedJob,
  type WebhookPayload,
} from "@wawisys/db";
import { db } from "../db";
import { env } from "../env";
import { safeFetch } from "../safe-fetch";
import { open } from "../secret-box";
import { signatureHeader } from "../webhooks/sign";
import { checkWebhookUrl } from "../webhooks/url-check";
import { limitsOf } from "../plan";

/** Abstände der Wiederholungen in Sekunden: 1 Min., 5 Min., 30 Min., 2 Std., 12 Std. */
export const RETRY_DELAYS = [60, 300, 1800, 7200, 43200];
const TIMEOUT_MS = 10_000;

/**
 * Eine Meldung zustellen. Erfolg = HTTP 2xx. Sonst neuer Job mit Abstand, bis die Versuche
 * aufgebraucht sind. Empfänger erkennen Wiederholungen an der gleichen Ereignis-ID.
 */
export async function deliverWebhook(job: ClaimedJob): Promise<void> {
  const payload = job.payload as unknown as WebhookPayload;
  const endpoint = await withTenant(db, job.tenantId, (tx) =>
    getWebhookEndpoint(tx, payload.endpointId),
  );
  // Webhooks gibt es ab dem Tarif Shop – nach einem Downgrade ruhen sie (T2). Löschmeldungen an
  // eigene Apps (F1) gehen trotzdem raus: Sie schützen Kundendaten.
  const mandatory = Object.hasOwn(APP_EVENTS, payload.event.type);
  if (endpoint && !mandatory && !(await limitsOf(job.tenantId)).limits.api) {
    await withTenant(db, job.tenantId, (tx) =>
      finishJob(tx, job.id, { status: "done", result: { skipped: "Tarif ohne Webhooks" } }),
    );
    return;
  }
  if (!endpoint || (!endpoint.active && payload.event.type !== "ping")) {
    await withTenant(db, job.tenantId, (tx) =>
      finishJob(tx, job.id, { status: "done", result: { skipped: "Ziel gelöscht oder pausiert" } }),
    );
    return;
  }

  const body = JSON.stringify({
    id: payload.event.id,
    type: payload.event.type,
    created_at: payload.event.createdAt,
    attempt: payload.attempt,
    data: payload.event.data,
  });

  let status: string;
  let ok = false;
  try {
    const url = await checkWebhookUrl(endpoint.url, {
      allowPrivate: env.NODE_ENV !== "production",
    });
    const res = await safeFetch(url, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "wawisys-webhooks/1",
        "X-Wawisys-Event": payload.event.type,
        "X-Wawisys-Delivery": payload.event.id,
        "X-Wawisys-Signature": signatureHeader(
          open(endpoint.secretEncrypted, "webhook_endpoints.secret_encrypted", endpoint.tenantId),
          body,
        ),
      },
      body,
    });
    ok = res.ok;
    status = `HTTP ${res.status}`;
  } catch (error) {
    status =
      error instanceof Error
        ? error.name === "TimeoutError"
          ? "Zeitüberschreitung"
          : error.message
        : "Fehler";
  }

  const retryIn = ok ? null : RETRY_DELAYS[payload.attempt - 1];
  await withTenant(db, job.tenantId, async (tx) => {
    await recordWebhookAttempt(tx, endpoint.id, `${status} · Versuch ${payload.attempt}`);
    if (retryIn !== undefined && retryIn !== null)
      await enqueueWebhookRetry(tx, job.tenantId, payload, retryIn);
    // Die App ist entfernt und weiß es (oder war nicht erreichbar): Ziel aufräumen
    else if (payload.event.type === "app.uninstalled") await deleteAppEndpoint(tx, endpoint.id);
    await finishJob(tx, job.id, {
      status: ok ? "done" : "failed",
      result: { status, attempt: payload.attempt, retryIn },
      error: ok ? null : status,
    });
  });
}
