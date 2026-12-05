import { and, arrayContains, asc, desc, eq, inArray } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  apiKeys,
  oauthAccessToken,
  subscriptionContracts,
  subscriptionEvents,
  subscriptionLines,
  webhookEndpoints,
} from "../schema/index.js";
import { enqueueEvent, type WebhookEvent } from "./webhooks.js";

/*
 * Abo-Ereignisse (Sprint S9, Schritt 3): jeder Eintrag im Verlauf eines Abos läuft hier durch und
 * meldet sich – in derselben Transaktion – als Webhook an die Ziele, die ihn abonniert haben.
 * Rein interne Einträge (Bestand fehlt, Geschenk fehlt, Prepaid-Hinweis) melden nichts.
 */

export type SubscriptionEventInput = typeof subscriptionEvents.$inferInsert;

const SILENT = new Set(["waiting_for_stock", "gift_missing", "prepaid_ending"]);

/** Webhook zu einem Eintrag im Verlauf; null = kein Webhook */
export function subscriptionWebhookType(type: string): WebhookEvent | null {
  if (SILENT.has(type)) return null;
  switch (type) {
    case "created":
      return "subscription.created";
    case "paused":
      return "subscription.paused";
    case "cancelled":
      return "subscription.cancelled";
    case "payment_failed":
      return "subscription.payment_failed";
    default:
      return "subscription.updated";
  }
}

type Contract = typeof subscriptionContracts.$inferSelect;
type Line = typeof subscriptionLines.$inferSelect;

/** Abo als JSON – gleich in REST-API (/api/v1/subscriptions) und Webhooks */
export function subscriptionJson(contract: Contract, lines: Line[]) {
  return {
    id: contract.id,
    number: contract.number,
    status: contract.status,
    customer_id: contract.customerId,
    email: contract.email,
    plan: {
      name: contract.terms.name,
      interval_unit: contract.terms.intervalUnit,
      interval_count: contract.terms.intervalCount,
    },
    payment_mode: contract.paymentMode,
    started_at: contract.startedAt.toISOString(),
    next_delivery_at: contract.nextAt?.toISOString() ?? null,
    deliveries: contract.deliveries,
    paused_until: contract.pausedUntil?.toISOString() ?? null,
    cancelled_at: contract.cancelledAt?.toISOString() ?? null,
    ends_after_delivery: contract.endsAfterDelivery,
    cancel_reason: contract.cancelReason,
    lines: lines.map((l) => ({
      variant_id: l.variantId,
      sku: l.sku,
      title: l.title,
      label: l.label || null,
      quantity: l.quantity,
      // null = aktueller Artikelpreis
      base_price: l.basePrice,
    })),
  };
}

export async function getSubscriptionJson(tx: Tx, contractId: string) {
  const [contract] = await tx
    .select()
    .from(subscriptionContracts)
    .where(eq(subscriptionContracts.id, contractId));
  if (!contract) return null;
  const lines = await tx
    .select()
    .from(subscriptionLines)
    .where(eq(subscriptionLines.contractId, contractId))
    .orderBy(asc(subscriptionLines.position));
  return subscriptionJson(contract, lines);
}

type Status = Contract["status"];

/** Abos für die REST-API, neueste zuerst, mit Positionen */
export async function listSubscriptionsJson(
  tx: Tx,
  filter: { status?: Status; customerId?: string; limit: number; offset: number },
) {
  const contracts = await tx
    .select()
    .from(subscriptionContracts)
    .where(
      and(
        filter.status ? eq(subscriptionContracts.status, filter.status) : undefined,
        filter.customerId ? eq(subscriptionContracts.customerId, filter.customerId) : undefined,
      ),
    )
    .orderBy(desc(subscriptionContracts.number))
    .limit(filter.limit)
    .offset(filter.offset);
  if (contracts.length === 0) return [];
  const lines = await tx
    .select()
    .from(subscriptionLines)
    .where(
      inArray(
        subscriptionLines.contractId,
        contracts.map((c) => c.id),
      ),
    )
    .orderBy(asc(subscriptionLines.position));
  return contracts.map((c) =>
    subscriptionJson(
      c,
      lines.filter((l) => l.contractId === c.id),
    ),
  );
}

/**
 * Wer hinter einer Änderung über API oder Claude steht: die Person, die den API-Schlüssel angelegt
 * bzw. den Connector verbunden hat – Abo-Änderungen stehen in ihrem Namen im Verlauf. null, wenn
 * es sie nicht mehr gibt.
 */
export async function personBehindToken(tx: Tx, tokenId: string): Promise<string | null> {
  const [kind, id] = tokenId.split(":", 2) as [string, string];
  if (kind === "api") {
    const [key] = await tx
      .select({ userId: apiKeys.createdBy })
      .from(apiKeys)
      .where(eq(apiKeys.id, id));
    return key?.userId ?? null;
  }
  if (kind === "oauth") {
    const [token] = await tx
      .select({ userId: oauthAccessToken.userId })
      .from(oauthAccessToken)
      .where(eq(oauthAccessToken.id, id));
    return token?.userId ?? null;
  }
  return null;
}

/** Eintrag im Verlauf schreiben und als Webhook melden */
export async function recordSubscriptionEvent(
  tx: Tx,
  event: SubscriptionEventInput,
): Promise<void> {
  await tx.insert(subscriptionEvents).values(event);
  const webhook = subscriptionWebhookType(event.type);
  if (!webhook) return;
  // Nur bauen, wenn jemand zuhört – Verlängerungen laufen in großen Schleifen
  const [target] = await tx
    .select({ id: webhookEndpoints.id })
    .from(webhookEndpoints)
    .where(
      and(eq(webhookEndpoints.active, true), arrayContains(webhookEndpoints.events, [webhook])),
    )
    .limit(1);
  if (!target) return;
  const subscription = await getSubscriptionJson(tx, event.contractId);
  if (!subscription) return;
  await enqueueEvent(tx, event.tenantId, webhook, {
    subscription,
    change: { type: event.type, actor: event.actor, details: event.details ?? {} },
  });
}
