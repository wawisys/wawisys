import { and, desc, eq, gt, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { berlinToday, formatBestBefore } from "../batch-rules.js";
import {
  DEFAULT_OFFER_END_DAYS,
  DEFAULT_OFFER_STEPS,
  daysLeft,
  lastSaleDay,
  normalizeSteps,
  stepPercent,
  type OfferStep,
} from "../offer-rules.js";
import { batchOffers, products, stockBatches, variants, warehouses } from "../schema/index.js";

/*
 * Angebot für genau eine Charge (KI Automat Sprint 2). Die ganze Charge ist Angebot: an der
 * Charge steht `offer_until`, dann zählt sie nicht im normalen Shop-Bestand (Trigger und
 * refresh_batch_expiry, Migration 0126). Normale Verkäufe, Abos, Sets und Marktplätze nehmen
 * sie damit nicht; verkauft wird sie nur über eine Warenkorbzeile mit diesem Angebot.
 * Alle Funktionen erwarten withTenant.
 */

export class OfferError extends Error {}

/** Laufendes Angebot einer Variante mit dem Rabatt, der heute gilt */
export interface ActiveOffer {
  id: string;
  variantId: string;
  batchId: string;
  batchNumber: string;
  bestBefore: string;
  endsOn: string;
  steps: OfferStep[];
  /** Rabatt heute */
  percent: number;
  /** Stück der Charge (ganze Charge ist Angebot) */
  stock: number;
}

export interface OfferRow extends ActiveOffer {
  endedAt: Date | null;
  createdAt: Date;
  /** Läuft es gerade (nicht beendet, nicht vorbei, Charge nicht leer)? */
  active: boolean;
  /** Warum es nicht (mehr) läuft; null = läuft */
  endReason: "manual" | "expired" | "sold_out" | "unavailable" | null;
  productTitle: string;
  sku: string;
}

const offerColumns = {
  id: batchOffers.id,
  variantId: batchOffers.variantId,
  batchId: batchOffers.batchId,
  batchNumber: stockBatches.number,
  bestBefore: sql<string>`${stockBatches.bestBefore}::text`,
  endsOn: sql<string>`${batchOffers.endsOn}::text`,
  steps: batchOffers.steps,
  endedAt: batchOffers.endedAt,
  createdAt: batchOffers.createdAt,
  stock: stockBatches.onHand,
  offerUntil: sql<string | null>`${stockBatches.offerUntil}::text`,
  blockedAt: stockBatches.blockedAt,
  sellable: warehouses.sellable,
  productTitle: products.title,
  sku: variants.sku,
};

function toRow(r: RawOffer, today: string): OfferRow {
  const left = daysLeft(r.bestBefore, today);
  const endReason: OfferRow["endReason"] = r.endedAt
    ? "manual"
    : r.endsOn < today
      ? "expired"
      : r.offerUntil !== r.endsOn || r.blockedAt || !r.sellable
        ? "unavailable"
        : r.stock <= 0
          ? "sold_out"
          : null;
  return {
    id: r.id,
    variantId: r.variantId,
    batchId: r.batchId,
    batchNumber: r.batchNumber,
    bestBefore: r.bestBefore,
    endsOn: r.endsOn,
    steps: r.steps,
    percent: stepPercent(r.steps, left),
    stock: Math.max(r.stock, 0),
    endedAt: r.endedAt,
    createdAt: r.createdAt,
    active: endReason === null,
    endReason,
    productTitle: r.productTitle,
    sku: r.sku,
  };
}

type RawOffer = Awaited<ReturnType<typeof offerQuery>>[number];

function offerQuery(tx: Tx) {
  return tx
    .select(offerColumns)
    .from(batchOffers)
    .innerJoin(stockBatches, eq(stockBatches.id, batchOffers.batchId))
    .innerJoin(warehouses, eq(warehouses.id, stockBatches.warehouseId))
    .innerJoin(variants, eq(variants.id, batchOffers.variantId))
    .innerJoin(products, eq(products.id, variants.productId));
}

/** Laufende Angebote je Variante (höchstens eins je Variante) */
export async function activeOffers(
  tx: Tx,
  variantIds: string[],
  today = berlinToday(),
): Promise<Map<string, ActiveOffer>> {
  if (variantIds.length === 0) return new Map();
  const rows = await offerQuery(tx).where(
    and(
      inArray(batchOffers.variantId, variantIds),
      isNull(batchOffers.endedAt),
      gte(batchOffers.endsOn, today),
      gt(stockBatches.onHand, 0),
    ),
  );
  const result = new Map<string, ActiveOffer>();
  for (const raw of rows) {
    const row = toRow(raw, today);
    if (row.active) result.set(row.variantId, row);
  }
  return result;
}

/** Ein Angebot mit Stand – auch beendete (für den Warenkorb und den Admin) */
export async function getOffer(
  tx: Tx,
  id: string,
  today = berlinToday(),
): Promise<OfferRow | null> {
  const [raw] = await offerQuery(tx).where(eq(batchOffers.id, id));
  return raw ? toRow(raw, today) : null;
}

/** Angebote einer Charge, neueste zuerst */
export async function offersForBatch(
  tx: Tx,
  batchId: string,
  today = berlinToday(),
): Promise<OfferRow[]> {
  const rows = await offerQuery(tx)
    .where(eq(batchOffers.batchId, batchId))
    .orderBy(desc(batchOffers.createdAt));
  return rows.map((r) => toRow(r, today));
}

/** Alle Angebote der Firma, neueste zuerst (Übersicht im Admin) */
export async function listOffers(tx: Tx, limit = 100, today = berlinToday()): Promise<OfferRow[]> {
  const rows = await offerQuery(tx).orderBy(desc(batchOffers.createdAt)).limit(limit);
  return rows.map((r) => toRow(r, today));
}

/**
 * Angebot für eine Charge starten. Prüft: MHD-Ware (kein Verbrauchsdatum), Charge frei und im
 * Shop-Lager mit Bestand, letzter Verkaufstag nicht vorbei, kein anderes laufendes Angebot für
 * die Variante. Die Charge zählt danach sofort nicht mehr im normalen Bestand.
 */
export async function startBatchOffer(
  tx: Tx,
  tenantId: string,
  input: {
    batchId: string;
    steps?: OfferStep[];
    endDays?: number;
    /** Spätestes Ende (KI Automat: Ende der Woche), sonst nur „endDays vor dem MHD“ */
    until?: string;
    userId?: string | null;
  },
  today = berlinToday(),
): Promise<OfferRow> {
  const endDays = input.endDays ?? DEFAULT_OFFER_END_DAYS;
  if (!Number.isInteger(endDays) || endDays < 0 || endDays > 180)
    throw new OfferError("Angebotsende: 0 bis 180 Tage vor dem MHD.");
  const steps = normalizeSteps(input.steps ?? DEFAULT_OFFER_STEPS, endDays);
  if (typeof steps === "string") throw new OfferError(steps);
  // Charge sperren: zwei gleichzeitige Starts laufen nacheinander durch die Prüfung
  const [batch] = await tx
    .select({
      id: stockBatches.id,
      variantId: stockBatches.variantId,
      bestBefore: sql<string | null>`${stockBatches.bestBefore}::text`,
      onHand: stockBatches.onHand,
      counted: stockBatches.counted,
      blockedAt: stockBatches.blockedAt,
      offerUntil: stockBatches.offerUntil,
      sellable: warehouses.sellable,
      expiryType: products.expiryType,
      isSet: products.isSet,
    })
    .from(stockBatches)
    .innerJoin(warehouses, eq(warehouses.id, stockBatches.warehouseId))
    .innerJoin(variants, eq(variants.id, stockBatches.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(stockBatches.id, input.batchId))
    .for("update", { of: stockBatches });
  if (!batch) throw new OfferError("Charge nicht gefunden.");
  if (batch.expiryType === "use_by")
    throw new OfferError("Ware mit Verbrauchsdatum kommt nicht ins MHD-Angebot.");
  if (!batch.bestBefore) throw new OfferError("Die Charge hat kein MHD.");
  if (batch.blockedAt) throw new OfferError("Die Charge ist gesperrt.");
  if (batch.bestBefore < today) throw new OfferError("Das MHD der Charge ist abgelaufen.");
  if (!batch.sellable) throw new OfferError("Die Charge liegt nicht in einem Lager für den Shop.");
  if (batch.onHand <= 0) throw new OfferError("Die Charge ist leer.");
  const lastDay = lastSaleDay(batch.bestBefore, endDays);
  const endsOn = input.until && input.until < lastDay ? input.until : lastDay;
  if (endsOn < today)
    throw new OfferError(
      `Zu spät: Der letzte Verkaufstag wäre der ${formatBestBefore(endsOn)} (${endDays} Tage vor dem MHD).`,
    );
  const running = await activeOffers(tx, [batch.variantId], today);
  if (running.size > 0)
    throw new OfferError("Für diesen Artikel läuft schon ein Angebot – bitte erst beenden.");
  const [created] = await tx
    .insert(batchOffers)
    .values({
      tenantId,
      batchId: batch.id,
      variantId: batch.variantId,
      steps,
      endsOn,
      createdBy: input.userId ?? null,
    })
    .returning({ id: batchOffers.id });
  await tx.update(stockBatches).set({ offerUntil: endsOn }).where(eq(stockBatches.id, batch.id));
  await tx.execute(sql`select refresh_batch_expiry()`);
  return (await getOffer(tx, created!.id, today))!;
}

/** Angebot von Hand beenden: die Charge zählt sofort wieder im normalen Bestand */
export async function endBatchOffer(tx: Tx, offerId: string): Promise<void> {
  const [offer] = await tx
    .update(batchOffers)
    .set({ endedAt: sql`coalesce(${batchOffers.endedAt}, now())` })
    .where(eq(batchOffers.id, offerId))
    .returning({ batchId: batchOffers.batchId, endsOn: batchOffers.endsOn });
  if (!offer) throw new OfferError("Angebot nicht gefunden.");
  await tx
    .update(stockBatches)
    .set({ offerUntil: null })
    .where(and(eq(stockBatches.id, offer.batchId), eq(stockBatches.offerUntil, offer.endsOn)));
  await tx.execute(sql`select refresh_batch_expiry()`);
}
