import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import {
  orderItems,
  orders,
  type ShippingSender,
  products,
  shippingAccounts,
  shippingLabels,
  shippingZones,
  variants,
} from "../schema/index.js";

/* Zugang zum Versanddienst für Etiketten (Sprint P1). Alle Funktionen erwarten withTenant. */

export type { ShippingSender };
export type ShippingProvider = (typeof shippingAccounts.$inferSelect)["provider"];
export type ShippingAccount = typeof shippingAccounts.$inferSelect;

export async function getShippingAccount(
  tx: Tx,
  provider: ShippingProvider = "sendcloud",
): Promise<ShippingAccount | null> {
  const [row] = await tx
    .select()
    .from(shippingAccounts)
    .where(eq(shippingAccounts.provider, provider));
  return row ?? null;
}

/** Verbinden oder neue Schlüssel; Absender und Gewichte bleiben erhalten */
export async function connectShippingAccount(
  tx: Tx,
  tenantId: string,
  input: {
    provider: ShippingProvider;
    publicKey: string;
    secretEncrypted: string;
    keyHint: string;
  },
): Promise<void> {
  await tx
    .insert(shippingAccounts)
    .values({ tenantId, ...input })
    .onConflictDoUpdate({
      target: [shippingAccounts.tenantId, shippingAccounts.provider],
      set: {
        publicKey: input.publicKey,
        secretEncrypted: input.secretEncrypted,
        keyHint: input.keyHint,
        updatedAt: new Date(),
      },
    });
}

export interface ShippingSettingsInput {
  senderAddressId: string | null;
  senderLabel: string | null;
  labelFormat: "a4" | "a6";
  packagingWeight: number;
  defaultWeight: number;
}

export async function updateShippingSettings(
  tx: Tx,
  provider: ShippingProvider,
  input: ShippingSettingsInput,
): Promise<boolean> {
  const rows = await tx
    .update(shippingAccounts)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(shippingAccounts.provider, provider))
    .returning({ provider: shippingAccounts.provider });
  return rows.length > 0;
}

/** Präfix der Zonen-Versandarten von DHL direkt (Sendcloud-Codes haben keins) */
export const DHL_DIRECT_PREFIX = "dhl-direct:";

/** Trennen: Zugang löschen, Versandarten der Zonen dieses Anbieters vergessen */
export async function disconnectShippingAccount(tx: Tx, provider: ShippingProvider): Promise<void> {
  await tx.delete(shippingAccounts).where(eq(shippingAccounts.provider, provider));
  const ofDhl = sql`${shippingZones.shippingOptionCode} like ${`${DHL_DIRECT_PREFIX}%`}`;
  await tx
    .update(shippingZones)
    .set({ shippingOptionCode: null, shippingOptionName: null })
    .where(provider === "dhl" ? ofDhl : sql`not (${ofDhl})`);
}

export interface DhlSettingsInput {
  billingNumbers: Record<string, string>;
  sender: ShippingSender;
  sandbox: boolean;
  labelFormat: "a4" | "a6";
  packagingWeight: number;
  defaultWeight: number;
}

/** DHL direkt: Abrechnungsnummern, Absender, Testmodus, Etikett und Gewichte */
export async function updateDhlSettings(tx: Tx, input: DhlSettingsInput): Promise<boolean> {
  const rows = await tx
    .update(shippingAccounts)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(shippingAccounts.provider, "dhl"))
    .returning({ provider: shippingAccounts.provider });
  return rows.length > 0;
}

/** Standard-Versandart einer Zone für Etiketten; null = beim Erstellen wählen */
export async function setZoneShippingOption(
  tx: Tx,
  zoneId: string,
  option: { code: string; name: string } | null,
): Promise<boolean> {
  const rows = await tx
    .update(shippingZones)
    .set({ shippingOptionCode: option?.code ?? null, shippingOptionName: option?.name ?? null })
    .where(eq(shippingZones.id, zoneId))
    .returning({ id: shippingZones.id });
  return rows.length > 0;
}

// ---------------------------------------------------------------- Etiketten (Schritt 2)

export type ShippingLabel = typeof shippingLabels.$inferSelect;

/**
 * Paketgewicht einer Bestellung in Gramm: Varianten × Menge (ohne Gewicht das Standardgewicht),
 * Box-Inhalte statt der Box, Artikel ohne Versand zählen nicht – plus Verpackung.
 */
export async function orderParcelWeight(
  tx: Tx,
  orderId: string,
  account: Pick<ShippingAccount, "defaultWeight" | "packagingWeight">,
  /** Nur diese Mengen je Position (Etikett für eine Teilsendung, L3) */
  only?: { orderItemId: string; quantity: number }[],
): Promise<number> {
  const all = await tx
    .select({
      id: orderItems.id,
      variantId: orderItems.variantId,
      quantity: orderItems.quantity,
      selection: orderItems.selection,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
  const picked = only ? new Map(only.map((l) => [l.orderItemId, l.quantity])) : null;
  const items = picked
    ? all.flatMap((i) => (picked.has(i.id) ? [{ ...i, quantity: picked.get(i.id)! }] : []))
    : all;
  const lines = items.flatMap((i) =>
    i.selection?.length
      ? i.selection.map((s) => ({ variantId: s.variantId, quantity: s.quantity * i.quantity }))
      : [{ variantId: i.variantId, quantity: i.quantity }],
  );
  const ids = lines.flatMap((l) => (l.variantId ? [l.variantId] : []));
  const known = ids.length
    ? await tx
        .select({ id: variants.id, weight: variants.weight, delivery: products.delivery })
        .from(variants)
        .innerJoin(products, eq(products.id, variants.productId))
        .where(inArray(variants.id, ids))
    : [];
  const byId = new Map(known.map((v) => [v.id, v]));
  let grams = 0;
  for (const line of lines) {
    const v = line.variantId ? byId.get(line.variantId) : undefined;
    if (v?.delivery === "none") continue;
    grams += line.quantity * (v?.weight ?? account.defaultWeight);
  }
  return Math.max(1, grams + account.packagingWeight);
}

/** Standard-Versandart für ein Lieferland (aus seiner Zone) */
export async function zoneOptionFor(
  tx: Tx,
  country: string,
): Promise<{ code: string; name: string } | null> {
  const [zone] = await tx
    .select({ code: shippingZones.shippingOptionCode, name: shippingZones.shippingOptionName })
    .from(shippingZones)
    .where(sql`${country} = any(${shippingZones.countries})`);
  return zone?.code ? { code: zone.code, name: zone.name ?? zone.code } : null;
}

export async function saveShippingLabel(
  tx: Tx,
  tenantId: string,
  input: Omit<typeof shippingLabels.$inferInsert, "tenantId" | "id" | "status" | "createdAt">,
): Promise<ShippingLabel> {
  const [row] = await tx
    .insert(shippingLabels)
    .values({ tenantId, ...input })
    .returning();
  return row!;
}

export async function setShippingLabelFile(tx: Tx, id: string, file: string): Promise<void> {
  await tx.update(shippingLabels).set({ file }).where(eq(shippingLabels.id, id));
}

export async function listShippingLabels(tx: Tx, orderId: string): Promise<ShippingLabel[]> {
  return tx
    .select()
    .from(shippingLabels)
    .where(eq(shippingLabels.orderId, orderId))
    .orderBy(desc(shippingLabels.createdAt));
}

export async function getShippingLabel(tx: Tx, id: string): Promise<ShippingLabel | null> {
  const [row] = await tx.select().from(shippingLabels).where(eq(shippingLabels.id, id));
  return row ?? null;
}

/** Als storniert vermerken; die Zeile bleibt als Nachweis */
export async function cancelShippingLabel(tx: Tx, id: string, now = new Date()): Promise<boolean> {
  const rows = await tx
    .update(shippingLabels)
    .set({ status: "cancelled", cancelledAt: now })
    .where(and(eq(shippingLabels.id, id), eq(shippingLabels.status, "created")))
    .returning({ id: shippingLabels.id });
  return rows.length > 0;
}

// ---------------------------------------------------------------- Schritt 3

/** Sendcloud: Status „Zugestellt“ */
export const DELIVERED_STATUS_ID = 11;

/** Bezahlte Bestellungen mit Versand und ohne aktives Etikett, älteste zuerst (Sammeletiketten) */
export async function ordersAwaitingLabel(tx: Tx, limit = 100) {
  return tx
    .select({
      id: orders.id,
      number: orders.number,
      createdAt: orders.createdAt,
      test: orders.test,
      total: orders.total,
      shippingAddress: orders.shippingAddress,
    })
    .from(orders)
    .where(
      and(
        eq(orders.status, "paid"),
        eq(orders.ships, true),
        sql`${orders.shippingAddress} is not null`,
        sql`not exists (select 1 from ${shippingLabels} l where l.order_id = ${orders.id} and l.status = 'created')`,
      ),
    )
    .orderBy(asc(orders.createdAt))
    .limit(limit);
}

export async function shippingLabelsByIds(tx: Tx, ids: string[]): Promise<ShippingLabel[]> {
  if (ids.length === 0) return [];
  return tx.select().from(shippingLabels).where(inArray(shippingLabels.id, ids));
}

/**
 * Status von Sendcloud übernehmen (Webhook). Ältere Meldungen überschreiben keine neueren;
 * „Zugestellt“ merkt sich den Zeitpunkt. Ergebnis: das Etikett oder null, wenn es keins gibt.
 */
export async function updateShippingLabelStatus(
  tx: Tx,
  parcelId: string,
  status: { id: number; message: string; at: Date },
): Promise<ShippingLabel | null> {
  const [row] = await tx
    .update(shippingLabels)
    .set({
      statusId: status.id,
      statusMessage: status.message.slice(0, 120),
      statusAt: status.at,
      ...(status.id === DELIVERED_STATUS_ID ? { deliveredAt: status.at } : {}),
    })
    .where(
      and(
        eq(shippingLabels.parcelId, parcelId),
        sql`(${shippingLabels.statusAt} is null or ${shippingLabels.statusAt} <= ${status.at.toISOString()}::timestamptz)`,
      ),
    )
    .returning();
  return row ?? null;
}

// ---------------------------------------------------------------- P1b Schritt 3

/** Firmen mit offenen DHL-Sendungen seit `since` (SECURITY DEFINER, Migration 0092) */
export async function dhlTrackingTenants(db: Executor, since: Date): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(
    sql`select dhl_tracking_tenants(${since.toISOString()}::timestamptz) as id`,
  );
  return rows.map((r) => r.id);
}

/**
 * Offene DHL-Sendungen, deren letzte Abfrage vor `checkedBefore` liegt – nie abgefragte und am
 * längsten nicht abgefragte zuerst. Testetiketten kennt die Sendungsverfolgung nicht.
 */
export async function dueDhlTrackingLabels(
  tx: Tx,
  opts: { since: Date; checkedBefore: Date; limit: number },
): Promise<{ id: string; trackingNumber: string }[]> {
  const rows = await tx
    .select({ id: shippingLabels.id, trackingNumber: shippingLabels.trackingNumber })
    .from(shippingLabels)
    .where(
      and(
        eq(shippingLabels.provider, "dhl"),
        eq(shippingLabels.status, "created"),
        eq(shippingLabels.test, false),
        isNull(shippingLabels.deliveredAt),
        sql`${shippingLabels.trackingNumber} is not null`,
        sql`${shippingLabels.createdAt} >= ${opts.since.toISOString()}::timestamptz`,
        or(
          isNull(shippingLabels.trackingCheckedAt),
          lt(shippingLabels.trackingCheckedAt, opts.checkedBefore),
        ),
      ),
    )
    .orderBy(
      sql`${shippingLabels.trackingCheckedAt} asc nulls first`,
      asc(shippingLabels.createdAt),
    )
    .limit(opts.limit);
  return rows.map((r) => ({ id: r.id, trackingNumber: r.trackingNumber! }));
}

/**
 * Ergebnis der DHL-Sendungsverfolgung speichern. Ohne Status (DHL kennt die Sendung noch nicht)
 * wird nur der Zeitpunkt der Abfrage vermerkt; ältere Meldungen überschreiben keine neueren.
 */
export async function saveDhlTracking(
  tx: Tx,
  id: string,
  checkedAt: Date,
  status: { message: string; at: Date; delivered: boolean } | null,
): Promise<void> {
  await tx
    .update(shippingLabels)
    .set({ trackingCheckedAt: checkedAt })
    .where(eq(shippingLabels.id, id));
  if (!status) return;
  await tx
    .update(shippingLabels)
    .set({
      statusMessage: status.message.slice(0, 120),
      statusAt: status.at,
      ...(status.delivered ? { deliveredAt: status.at } : {}),
    })
    .where(
      and(
        eq(shippingLabels.id, id),
        sql`(${shippingLabels.statusAt} is null or ${shippingLabels.statusAt} <= ${status.at.toISOString()}::timestamptz)`,
      ),
    );
}
