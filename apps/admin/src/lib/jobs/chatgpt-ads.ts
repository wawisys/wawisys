import {
  buildOrderEvent,
  conversionEventId,
  eventsBody,
  sendEvents,
} from "@wawisys/apps/chatgpt-ads";
import {
  activeChatgptAdsSettings,
  capturesConversions,
  finishConversion,
  finishJob,
  getConversionContext,
  retryConversion,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { db } from "../db";
import { open } from "../secret-box";

/** Wiederholungen bei Netzwerkfehler, 429 oder 5xx: nach 1 Min., 10 Min. und 1 Std. */
const RETRY_DELAYS = [60, 600, 3600];
/** OpenAI nimmt Events bis 7 Tage alt – Puffer, damit die Zeit sicher passt */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000 - 10 * 60 * 1000;

/**
 * App „ChatGPT Ads“: eine Bestellung als „order_created“ an die Conversions API senden.
 * Zeitpunkt des Events ist die Bestellung (nicht der Versand); ist sie älter als 7 Tage, nimmt
 * OpenAI sie nicht mehr an – dann wird übersprungen statt fehlzuschlagen.
 */
export async function sendChatgptAdsConversion(job: ClaimedJob): Promise<void> {
  const orderId = String(job.payload.orderId ?? "");
  const data = await withTenant(db, job.tenantId, async (tx) => ({
    settings: await activeChatgptAdsSettings(tx),
    context: await getConversionContext(tx, orderId),
  }));
  const done = (result: Record<string, unknown>) =>
    withTenant(db, job.tenantId, (tx) => finishJob(tx, job.id, { status: "done", result }));

  const { settings, context } = data;
  if (!context || context.conversion.status !== "queued") {
    await done({ skipped: "Nicht mehr vorgemerkt" });
    return;
  }
  if (!capturesConversions(settings)) {
    await withTenant(db, job.tenantId, (tx) =>
      finishConversion(tx, orderId, {
        status: "skipped",
        httpStatus: null,
        response: "App entfernt oder Server-Events ausgeschaltet",
      }),
    );
    await done({ skipped: "ausgeschaltet" });
    return;
  }
  const { order, items, conversion } = context;
  if (Date.now() - order.createdAt.getTime() > MAX_AGE_MS) {
    await withTenant(db, job.tenantId, (tx) =>
      finishConversion(tx, orderId, {
        status: "skipped",
        httpStatus: null,
        response: "Bestellung älter als 7 Tage – OpenAI nimmt sie nicht mehr an",
      }),
    );
    await done({ skipped: "zu alt" });
    return;
  }

  let apiKey: string;
  try {
    apiKey = open(
      settings.apiKeyEncrypted!,
      "chatgpt_ads_settings.api_key_encrypted",
      job.tenantId,
    );
  } catch {
    await withTenant(db, job.tenantId, (tx) =>
      finishConversion(tx, orderId, {
        status: "failed",
        httpStatus: null,
        response: "API-Schlüssel ließ sich nicht entschlüsseln – bitte neu eintragen",
      }),
    );
    await done({ failed: "Schlüssel" });
    return;
  }

  const address = order.billingAddress;
  const event = buildOrderEvent({
    eventId: conversionEventId(order.id),
    timestampMs: order.createdAt.getTime(),
    sourceUrl: conversion.sourceUrl,
    amount: order.total,
    currency: "EUR",
    email: order.email,
    phone: order.phone,
    name: address.name,
    postalCode: address.postalCode,
    city: address.city,
    country: address.country,
    items,
    oppref: conversion.oppref,
    obref: conversion.obref,
    ipAddress: conversion.ipAddress,
    userAgent: conversion.userAgent,
  });
  const validateOnly = conversion.validateOnly ?? settings.validateOnly;
  const result = await sendEvents(settings.pixelId, apiKey, eventsBody([event], validateOnly));
  const attempt = conversion.attempts + 1;
  const retry = !result.ok && result.retry && attempt <= RETRY_DELAYS.length;

  await withTenant(db, job.tenantId, async (tx) => {
    await finishConversion(tx, orderId, {
      status: result.ok ? "sent" : retry ? "queued" : "failed",
      httpStatus: result.status,
      response: result.body,
    });
    if (retry) await retryConversion(tx, job.tenantId, orderId, RETRY_DELAYS[attempt - 1]!);
  });
  await done({ status: result.status, ok: result.ok, retry });
}
