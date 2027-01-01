import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { withTenant, type Database, type Executor, type Tx } from "../client.js";
import { addDays, berlinToday, formatBestBefore } from "../batch-rules.js";
import { formatPrice, variantLabel } from "../catalog-rules.js";
import { lastSaleDay as batchLastSale, MAX_OFFER_PERCENT, offerPrice } from "../offer-rules.js";
import { remnantPrice, remnantReference } from "../remnant-rules.js";
import {
  berlinAt,
  berlinHour,
  berlinParts,
  configProblem,
  formatRunResult,
  weekOfferEnd,
  type RunResult,
  isoWeek,
  mhdWeeklyConfig,
  MODE_LABELS,
  OPEN_RUN_STATUSES,
  rankCandidates,
  reached,
  scheduledMailAt,
  scheduleProblem,
  STANDARD_PROMOTION_TEXTS,
  type AutomationMode,
  type BatchCandidate,
  type CandidateVerdict,
  type MhdWeeklyConfig,
  type OfferKind,
  type OfferTexts,
  type RunStatus,
} from "../automation-rules.js";
import {
  automationLog,
  automationRuns,
  automations,
  campaigns,
  productImages,
  products,
  salePromotionProducts,
  stockBatches,
  stockMovements,
  user,
  variants,
  warehouses,
} from "../schema/index.js";
import type { CampaignImage } from "../schema/automations.js";
import { activeOffers, endBatchOffer, getOffer, OfferError, startBatchOffer } from "./offers.js";
import { tenantLimits } from "./limits.js";
import { lowestPrices } from "./prices.js";
import {
  applyRemnant,
  remnantCandidates,
  RemnantError,
  variantPrices,
  type RemnantCandidate,
} from "./remnants.js";
import {
  createPromotion,
  lockPromotion,
  offeredProducts,
  promotionLead,
  runningPromotionProducts,
  selectPromotion,
  type PromotionScope,
} from "./promotions.js";
import {
  activeSales,
  endRunSales,
  runSaleIsActive,
  SaleError,
  startPromotionSales,
  startSale,
} from "./sales.js";
import {
  articleCount,
  PROMOTION_TITLE_MAX,
  salePrice,
  saleReference,
  skippedText,
} from "../sale-rules.js";

/*
 * KI Automat (Sprint 3): Einstellungen, Läufe, Freigabe, Protokoll. Ein Lauf je Kalenderwoche:
 * vorbereiten (Charge nach festen Regeln, Texte von der KI oder Standardtext) → je nach Modus
 * Vorschau, Freigabe oder gleich freigegeben → zur Live-Zeit Angebot je Charge starten → endet mit
 * dem Angebot. Die KI kommt als Funktion von außen (`writeTexts`), damit Tests ohne Gateway laufen.
 */

export class AutomationError extends Error {}

export type Automation = typeof automations.$inferSelect;
export type AutomationRun = typeof automationRuns.$inferSelect;
export type AutomationLogEntry = typeof automationLog.$inferSelect & { userName: string | null };

/** Was die KI über den Artikel bekommt – nie Kundendaten */
export interface TextInput {
  productTitle: string;
  description: string;
  percent: number;
  offerPrice: number;
  /** MHD: Normalpreis; Restbestand: Tiefstpreis der letzten 30 Tage */
  listPrice: number;
  /** null = Restbestand */
  bestBefore: string | null;
  kind: OfferKind;
}

export interface TextResult {
  texts: OfferTexts;
  source: "ai" | "standard";
  /** Warum der Standardtext; null bei KI-Text */
  note: string | null;
  ms: number | null;
}

export type WriteTexts = (input: TextInput, allowAi: boolean) => Promise<TextResult>;

/** Automation der Firma; legt sie beim ersten Aufruf aus an */
export async function getAutomation(tx: Tx, tenantId: string): Promise<Automation> {
  await tx
    .insert(automations)
    .values({ tenantId, app: "mhd_weekly" })
    .onConflictDoNothing({ target: [automations.tenantId, automations.app] });
  const [row] = await tx.select().from(automations).where(eq(automations.app, "mhd_weekly"));
  return row!;
}

/** Eintrag im Protokoll des Automaten (auch für Kampagnen) */
export async function automationLogEntry(
  tx: Tx,
  tenantId: string,
  automationId: string,
  message: string,
  extra: { runId?: string | null; userId?: string | null; detail?: Record<string, unknown> } = {},
) {
  await tx.insert(automationLog).values({
    tenantId,
    automationId,
    message: message.slice(0, 500),
    runId: extra.runId ?? null,
    userId: extra.userId ?? null,
    detail: extra.detail ?? null,
    // Uhrzeit des Eintrags, nicht der Transaktion: mehrere Einträge bleiben in Reihenfolge
    createdAt: sql`clock_timestamp()`,
  });
}

/** Einschalten, Modus und Grenzen ändern (nur Inhaber) – jede Änderung steht im Protokoll */
export async function saveAutomation(
  tx: Tx,
  tenantId: string,
  input: { enabled: boolean; mode: AutomationMode; config: MhdWeeklyConfig },
  userId: string | null,
): Promise<void> {
  const problem = configProblem(input.config);
  if (problem) throw new AutomationError(problem);
  const current = await getAutomation(tx, tenantId);
  const before = mhdWeeklyConfig(current.config);
  const changes: string[] = [];
  if (current.enabled !== input.enabled)
    changes.push(input.enabled ? "eingeschaltet" : "ausgeschaltet");
  if (current.mode !== input.mode) changes.push(`Modus auf „${MODE_LABELS[input.mode]}“`);
  if (JSON.stringify(before) !== JSON.stringify(input.config)) changes.push("Grenzen geändert");
  if (changes.length === 0) return;
  await tx
    .update(automations)
    .set({
      enabled: input.enabled,
      mode: input.mode,
      config: input.config,
      updatedBy: userId,
      updatedAt: sql`now()`,
    })
    .where(eq(automations.id, current.id));
  await automationLogEntry(tx, tenantId, current.id, `MHD-Wochenangebot: ${changes.join(", ")}`, {
    userId,
    detail: {
      before: { enabled: current.enabled, mode: current.mode, config: before },
      after: input,
    },
  });
}

/**
 * „Alles anhalten“: sofort – offene Läufe gestoppt, laufende Angebote des Automaten beendet; der
 * Worker tut nichts mehr, bis jemand fortsetzt.
 */
export async function pauseAutomation(tx: Tx, tenantId: string, userId: string | null) {
  const automation = await getAutomation(tx, tenantId);
  const [locked] = await tx
    .select()
    .from(automations)
    .where(eq(automations.id, automation.id))
    .for("update");
  if (locked!.pausedAt) return;
  await tx
    .update(automations)
    .set({ pausedAt: sql`now()`, updatedBy: userId, updatedAt: sql`now()` })
    .where(eq(automations.id, automation.id));
  const open = await tx
    .update(automationRuns)
    .set({ status: "stopped", updatedAt: sql`now()` })
    .where(
      and(
        eq(automationRuns.automationId, automation.id),
        inArray(automationRuns.status, OPEN_RUN_STATUSES),
      ),
    )
    .returning({
      id: automationRuns.id,
      offerId: automationRuns.batchOfferId,
      saleId: automationRuns.saleId,
      promotionId: automationRuns.promotionId,
    });
  for (const run of open) {
    if (run.offerId) await endBatchOffer(tx, run.offerId);
    // Befristeter Rabatt (M19): sofort wieder der normale Preis
    await endRunSales(tx, run, "stopped");
  }
  // Laufende Angebotsmails (Sprint 5) sofort stoppen; offene Empfänger werden übersprungen
  await tx.execute(sql`
    with stopped as (
      update newsletter_campaigns
      set status = 'cancelled', stop_reason = 'Alles angehalten', finished_at = now(), updated_at = now()
      where status = 'sending' and automation_campaign_id is not null
      returning id
    )
    update newsletter_deliveries set status = 'skipped', error = 'gestoppt: Alles angehalten'
    where status = 'queued' and campaign_id in (select id from stopped)`);
  await automationLogEntry(
    tx,
    tenantId,
    automation.id,
    open.length > 0
      ? `Alles angehalten – ${open.length} ${open.length === 1 ? "Lauf" : "Läufe"} gestoppt`
      : "Alles angehalten",
    { userId },
  );
}

export async function resumeAutomation(tx: Tx, tenantId: string, userId: string | null) {
  const automation = await getAutomation(tx, tenantId);
  if (!automation.pausedAt) return;
  await tx
    .update(automations)
    .set({ pausedAt: null, updatedBy: userId, updatedAt: sql`now()` })
    .where(eq(automations.id, automation.id));
  await automationLogEntry(tx, tenantId, automation.id, "Fortgesetzt", { userId });
}

export async function listRuns(tx: Tx, limit = 20): Promise<AutomationRun[]> {
  return tx.select().from(automationRuns).orderBy(desc(automationRuns.createdAt)).limit(limit);
}

export async function getRun(tx: Tx, id: string): Promise<AutomationRun | null> {
  const [row] = await tx.select().from(automationRuns).where(eq(automationRuns.id, id));
  return row ?? null;
}

export async function listAutomationLog(
  tx: Tx,
  { limit = 100, runId }: { limit?: number; runId?: string } = {},
): Promise<AutomationLogEntry[]> {
  return tx
    .select({ ...logColumns, userName: user.name })
    .from(automationLog)
    .leftJoin(user, eq(user.id, automationLog.userId))
    .where(runId ? eq(automationLog.runId, runId) : undefined)
    .orderBy(desc(automationLog.createdAt))
    .limit(limit);
}

const logColumns = {
  id: automationLog.id,
  tenantId: automationLog.tenantId,
  automationId: automationLog.automationId,
  runId: automationLog.runId,
  userId: automationLog.userId,
  message: automationLog.message,
  detail: automationLog.detail,
  createdAt: automationLog.createdAt,
};

/** Chargen, die das MHD-Wochenangebot prüft: MHD-Ware, frei, im Shop-Lager, mit Bestand */
export async function automationCandidates(
  tx: Tx,
  today = berlinToday(),
  /** Ab diesem Tag soll das neue Angebot laufen: ein Angebot, das vorher endet, sperrt nicht */
  from = today,
): Promise<(BatchCandidate & { description: string })[]> {
  const since = new Date(Date.parse(`${addDays(today, -28)}T00:00:00Z`));
  const rows = await tx
    .select({
      batchId: stockBatches.id,
      variantId: stockBatches.variantId,
      productTitle: products.title,
      description: products.description,
      productOptions: products.options,
      optionValues: variants.optionValues,
      batchNumber: stockBatches.number,
      bestBefore: sql<string>`${stockBatches.bestBefore}::text`,
      onHand: stockBatches.onHand,
      listPrice: variants.priceGross,
      hasImage: sql<boolean>`exists (select 1 from ${productImages} i where i.product_id = ${products.id})`,
      sold: sql<number>`coalesce((select -sum(m.quantity) from ${stockMovements} m
        where m.variant_id = ${variants.id} and m.reason = 'sale'
          and m.created_at >= ${since.toISOString()}::timestamptz), 0)::int`,
    })
    .from(stockBatches)
    .innerJoin(warehouses, eq(warehouses.id, stockBatches.warehouseId))
    .innerJoin(variants, eq(variants.id, stockBatches.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      and(
        eq(warehouses.sellable, true),
        // Frei: nicht gesperrt, nicht (mehr) im Angebot, wenn das neue starten soll
        isNull(stockBatches.blockedAt),
        sql`(${stockBatches.offerUntil} is null or ${stockBatches.offerUntil} < ${from}::date)`,
        isNotNull(stockBatches.bestBefore),
        gt(stockBatches.onHand, 0),
        gte(stockBatches.bestBefore, today),
        eq(products.active, true),
        eq(products.expiryType, "best_before"),
      ),
    );
  // Varianten mit laufendem Angebot kommen nicht infrage (eins je Artikel)
  const running = await activeOffers(tx, [...new Set(rows.map((r) => r.variantId))], from);
  return rows
    .filter((r) => !running.has(r.variantId))
    .map(({ productOptions, optionValues, sold, ...r }) => ({
      ...r,
      label: variantLabel(optionValues, productOptions),
      dailySales: Math.max(0, sold) / 28,
    }));
}

/** KI-Läufe in diesem Monat: wie viele erlaubt (Tarif), wie viele schon mit KI-Text */
export async function aiRunsLeft(tx: Tx, now = new Date()): Promise<number> {
  const { limits } = await tenantLimits(tx, now);
  if (!limits.aiRuns) return 0;
  const month = berlinParts(now).date.slice(0, 7);
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(automationRuns)
    .where(
      and(
        eq(automationRuns.textSource, "ai"),
        sql`to_char(${automationRuns.createdAt} at time zone 'Europe/Berlin', 'YYYY-MM') = ${month}`,
      ),
    );
  return Math.max(0, limits.aiRuns - (row?.n ?? 0));
}

/** Live-Zeitpunkt einer Woche als UTC-Zeitpunkt (Stunde in Europe/Berlin) */
export function liveTime(date: string, config: MhdWeeklyConfig): Date {
  return berlinAt(date, config.liveDay, config.liveHour);
}

/** Zeitpunkt der Angebotsmail in der Woche von `date` (Sprint 6) */
export function mailTime(date: string, config: MhdWeeklyConfig): Date {
  return berlinAt(date, config.mailDay, config.mailHour);
}

/** Was der Wochenlauf vorbereitet: MHD-Angebot und Restposten (Sprint M15), je Art ein Lauf */
interface Claimed {
  automation: Automation;
  config: MhdWeeklyConfig;
  lastSaleDay: string;
  mhd: {
    run: AutomationRun;
    verdicts: CandidateVerdict[];
    best: CandidateVerdict | null;
    description: string;
    allowAi: boolean;
  } | null;
  remnant: { run: AutomationRun; candidate: RemnantCandidate; allowAi: boolean } | null;
}

/**
 * Läufe dieser Woche vorbereiten: ein MHD-Angebot und – seit Sprint M15 – zusätzlich ein
 * Restposten (Haken am Artikel oder vom Automaten gefundener Ladenhüter). `force` = „Testlauf
 * jetzt“ (auch vor der Zeit und wenn der Automat aus ist) legt fehlende Arten nach. Der Takt legt
 * nur an, solange es für die Woche noch gar keinen Lauf gibt – so schiebt ein Update mitten in der
 * Woche keinen Restposten nach. Gibt die vorbereiteten Läufe zurück (MHD zuerst).
 */
export async function prepareRuns(
  db: Database,
  tenantId: string,
  writeTexts: WriteTexts,
  {
    now = new Date(),
    force = false,
    userId = null,
  }: { now?: Date; force?: boolean; userId?: string | null } = {},
): Promise<AutomationRun[]> {
  const today = berlinParts(now).date;
  const period = isoWeek(today);
  // 1. Läufe anlegen – eindeutig je Woche und Art, ein zweiter Start bekommt nichts
  const claimed = await withTenant(db, tenantId, async (tx): Promise<Claimed | null> => {
    const automation = await getAutomation(tx, tenantId);
    if (automation.pausedAt) {
      if (force) throw new AutomationError("Der Automat ist angehalten – erst fortsetzen.");
      return null;
    }
    const config = mhdWeeklyConfig(automation.config);
    if (!force && (!automation.enabled || !reached(now, config.prepareDay, config.prepareHour)))
      return null;
    const existing = await tx
      .select({ kind: automationRuns.kind })
      .from(automationRuns)
      .where(
        and(
          eq(automationRuns.automationId, automation.id),
          eq(automationRuns.periodKey, period),
          // Selbst angelegte Angebote (M18) belegen keinen Wochenlauf
          eq(automationRuns.origin, "auto"),
        ),
      )
      .for("update");
    if (!force && existing.length > 0) return null;
    const has = new Set(existing.map((r) => r.kind));
    if (has.has("mhd") && has.has("remnant"))
      throw new AutomationError("Für diese Woche gibt es schon beide Läufe.");
    const claim = async (kind: "mhd" | "remnant") => {
      const [run] = await tx
        .insert(automationRuns)
        .values({
          tenantId,
          automationId: automation.id,
          periodKey: period,
          mode: automation.mode,
          kind,
        })
        .onConflictDoNothing({
          target: [automationRuns.automationId, automationRuns.periodKey, automationRuns.kind],
          where: sql`${automationRuns.origin} = 'auto'`,
        })
        .returning();
      return run ?? null;
    };
    const liveDay = berlinParts(liveTime(today, config)).date;
    const from = liveDay > today ? liveDay : today;
    let aiLeft = await aiRunsLeft(tx, now);
    // MHD zuerst – bei nur einem freien KI-Lauf bekommt das MHD-Angebot den KI-Text
    let mhd: Claimed["mhd"] = null;
    let blocked: string | null = null;
    let planned: Awaited<ReturnType<typeof plannedTargets>> | null = null;
    if (!has.has("mhd")) {
      const run = await claim("mhd");
      if (run) {
        await automationLogEntry(
          tx,
          tenantId,
          automation.id,
          force ? "Testlauf gestartet" : "Lauf gestartet",
          { runId: run.id, userId },
        );
        // Charge oder Artikel schon in einem verschobenen Lauf einer anderen Woche: nicht doppelt
        planned ??= await plannedTargets(tx, automation.id, period);
        const taken = planned;
        const candidates = (await automationCandidates(tx, today, from)).filter(
          (c) => !taken.batchIds.has(c.batchId),
        );
        const verdicts = rankCandidates(
          candidates.map(({ description: _d, ...c }) => c),
          config,
          today,
        );
        const best = verdicts.find((v) => !v.excluded) ?? null;
        const allowAi = best !== null && aiLeft > 0;
        if (allowAi) aiLeft -= 1;
        if (best)
          blocked =
            (
              await tx
                .select({ productId: variants.productId })
                .from(variants)
                .where(eq(variants.id, best.variantId))
            )[0]?.productId ?? null;
        mhd = {
          run,
          verdicts: verdicts.slice(0, 20),
          best,
          description: best
            ? (candidates.find((c) => c.batchId === best.batchId)?.description ?? "")
            : "",
          allowAi,
        };
      }
    }
    let remnant: Claimed["remnant"] = null;
    if (!has.has("remnant")) {
      planned ??= await plannedTargets(tx, automation.id, period);
      const candidate =
        (
          await remnantCandidates(tx, now, {
            auto: config.remnantAuto
              ? {
                  days: config.remnantDays,
                  months: config.remnantMonths,
                  percent: config.remnantPercent,
                }
              : null,
          })
        ).find((c) => c.productId !== blocked && !planned!.productIds.has(c.productId)) ?? null;
      if (candidate) {
        const run = await claim("remnant");
        if (run) {
          if (!mhd)
            await automationLogEntry(
              tx,
              tenantId,
              automation.id,
              force ? "Testlauf gestartet" : "Lauf gestartet",
              { runId: run.id, userId },
            );
          remnant = { run, candidate, allowAi: aiLeft > 0 };
        }
      }
    }
    if (!mhd && !remnant) {
      if (force)
        throw new AutomationError(
          "Für diese Woche gibt es schon einen Lauf – und keinen Restposten dazu.",
        );
      return null;
    }
    return { automation, config, lastSaleDay: weekOfferEnd(from, config), mhd, remnant };
  });
  if (!claimed) return [];
  const runs: AutomationRun[] = [];
  if (claimed.mhd) {
    const run = await prepareMhdRun(db, tenantId, writeTexts, claimed, claimed.mhd, now, today);
    if (run) runs.push(run);
  }
  if (claimed.remnant) {
    const run = await prepareRemnantRun(
      db,
      tenantId,
      writeTexts,
      claimed,
      claimed.remnant,
      now,
      today,
    );
    if (run) runs.push(run);
  }
  return runs;
}

/** Wie prepareRuns, gibt aber nur den ersten Lauf zurück (MHD vor Restposten) oder null */
export async function prepareRun(
  db: Database,
  tenantId: string,
  writeTexts: WriteTexts,
  options: { now?: Date; force?: boolean; userId?: string | null } = {},
): Promise<AutomationRun | null> {
  return (await prepareRuns(db, tenantId, writeTexts, options))[0] ?? null;
}

const preparedNote = (status: RunStatus) =>
  status === "prepared"
    ? "Nur Vorschau."
    : status === "awaiting_approval"
      ? "Wartet auf Freigabe."
      : "Vollautomatisch freigegeben.";

const textNote = (text: { source: "ai" | "standard"; note: string | null }) =>
  text.source === "ai" ? "Texte von der KI." : `Standardtext${text.note ? ` (${text.note})` : ""}.`;

/** MHD-Angebot vorschlagen – oder den Lauf auslassen, wenn keine Charge passt */
async function prepareMhdRun(
  db: Database,
  tenantId: string,
  writeTexts: WriteTexts,
  claimed: Claimed,
  mhd: NonNullable<Claimed["mhd"]>,
  now: Date,
  today: string,
): Promise<AutomationRun | null> {
  const { automation, config } = claimed;
  const { run, verdicts, best } = mhd;
  if (!best) {
    return withTenant(db, tenantId, async (tx) => {
      const [done] = await tx
        .update(automationRuns)
        .set({ status: "skipped", candidates: verdicts, updatedAt: sql`now()` })
        .where(eq(automationRuns.id, run.id))
        .returning();
      await automationLogEntry(
        tx,
        tenantId,
        automation.id,
        verdicts.length === 0
          ? "Keine Charge mit MHD im Shop – kein MHD-Angebot diese Woche"
          : `Keine passende Charge – ${verdicts.length} geprüft, kein MHD-Angebot diese Woche`,
        { runId: run.id },
      );
      return done!;
    });
  }
  // 2. Texte – außerhalb der Transaktion, die KI kann dauern
  const text = await writeTexts(
    {
      productTitle: best.productTitle,
      description: mhd.description,
      percent: best.percent,
      offerPrice: best.offerPrice,
      listPrice: best.listPrice,
      bestBefore: best.bestBefore,
      kind: "mhd",
    },
    mhd.allowAi,
  );
  // 3. Ergebnis – inzwischen angehalten? Dann bleibt der Lauf gestoppt
  return withTenant(db, tenantId, async (tx) => {
    const [current] = await tx
      .select()
      .from(automationRuns)
      .where(eq(automationRuns.id, run.id))
      .for("update");
    if (!current || current.status !== "planned") return current ?? null;
    const status = preparedStatus(automation.mode);
    const live = liveTime(today, config);
    const [done] = await tx
      .update(automationRuns)
      .set({
        status,
        candidates: verdicts,
        batchId: best.batchId,
        decision: {
          percent: best.percent,
          offerPrice: best.offerPrice,
          listPrice: best.listPrice,
          bestBefore: best.bestBefore,
          lastSaleDay: best.lastSaleDay,
          quantity: best.onHand,
          productTitle: best.productTitle,
        },
        texts: text.texts,
        textSource: text.source,
        textNote: text.note,
        aiMs: text.ms,
        // Live-Zeit vorbei (Testlauf nach Donnerstag): gleich nach der Freigabe
        liveAt: live < now ? now : live,
        approvedAt: status === "approved" ? sql`now()` : null,
        updatedAt: sql`now()`,
      })
      .where(eq(automationRuns.id, run.id))
      .returning();
    // Angebotsbanner zum Vorschlag (Sprint 4); die Bilder rendert der Worker
    await tx
      .insert(campaigns)
      .values({ tenantId, runId: run.id, template: config.bannerTemplate })
      .onConflictDoNothing();
    await automationLogEntry(
      tx,
      tenantId,
      automation.id,
      `Vorschlag: ${best.productTitle}, Charge ${best.batchNumber} (MHD ${formatBestBefore(best.bestBefore)}), ${best.onHand} Stück, ${formatPrice(best.offerPrice)} statt ${formatPrice(best.listPrice)}. ${textNote(text)} ${preparedNote(status)}`,
      { runId: run.id, detail: { rank: best.rank, expectedRest: best.expectedRest } },
    );
    return done!;
  });
}

/** Statuswechsel nach dem Vorbereiten, je Modus */
const preparedStatus = (mode: AutomationMode): RunStatus =>
  mode === "preview" ? "prepared" : mode === "approval" ? "awaiting_approval" : "approved";

/** Restposten vorschlagen: Texte, Entscheidung, Banner – wie bei einer Charge */
async function prepareRemnantRun(
  db: Database,
  tenantId: string,
  writeTexts: WriteTexts,
  claimed: Claimed,
  { run, candidate: remnant, allowAi }: NonNullable<Claimed["remnant"]>,
  now: Date,
  today: string,
): Promise<AutomationRun | null> {
  const { automation, config } = claimed;
  const text = await writeTexts(
    {
      productTitle: remnant.productTitle,
      description: remnant.description,
      percent: remnant.percent,
      offerPrice: remnant.newPrice,
      listPrice: remnant.reference,
      bestBefore: null,
      kind: "remnant",
    },
    allowAi,
  );
  return withTenant(db, tenantId, async (tx) => {
    const [current] = await tx
      .select()
      .from(automationRuns)
      .where(eq(automationRuns.id, run.id))
      .for("update");
    if (!current || current.status !== "planned") return current ?? null;
    const status = preparedStatus(automation.mode);
    const live = liveTime(today, config);
    const [done] = await tx
      .update(automationRuns)
      .set({
        status,
        variantId: remnant.variantId,
        decision: {
          percent: remnant.percent,
          offerPrice: remnant.newPrice,
          listPrice: remnant.reference,
          bestBefore: null,
          lastSaleDay: claimed.lastSaleDay,
          quantity: remnant.stock,
          productTitle: remnant.productTitle,
          source: remnant.source,
          reason: remnant.reason,
        },
        texts: text.texts,
        textSource: text.source,
        textNote: text.note,
        aiMs: text.ms,
        liveAt: live < now ? now : live,
        approvedAt: status === "approved" ? sql`now()` : null,
        updatedAt: sql`now()`,
      })
      .where(eq(automationRuns.id, run.id))
      .returning();
    await tx
      .insert(campaigns)
      .values({ tenantId, runId: run.id, template: config.bannerTemplate })
      .onConflictDoNothing();
    await automationLogEntry(
      tx,
      tenantId,
      automation.id,
      `Vorschlag Restposten (${remnant.source === "flag" ? "Haken am Artikel" : `gefunden: ${remnant.reason}`}): ${remnant.productTitle}, ${remnant.stock} Stück, Preis dauerhaft ${formatPrice(remnant.newPrice)} statt ${formatPrice(remnant.reference)} (−${remnant.percent} % vom Tiefstpreis der letzten 30 Tage). ${textNote(text)} ${preparedNote(status)}`,
      { runId: run.id, detail: { rank: remnant.rank, source: remnant.source } },
    );
    return done!;
  });
}

/**
 * „Andere Charge“ (Sprint 6): ein Vorschlag, der noch nicht live ist, nimmt die nächstbeste
 * Charge, die in diesem Lauf noch nicht vorgeschlagen war – mit neuen Texten und neuem Banner
 * (ein eigenes Bild fällt weg). Gibt den Lauf und ein entferntes eigenes Bild zurück.
 */
export async function otherBatch(
  db: Database,
  tenantId: string,
  runId: string,
  writeTexts: WriteTexts,
  { now = new Date(), userId = null }: { now?: Date; userId?: string | null } = {},
): Promise<{ run: AutomationRun; removedImage: CampaignImage | null }> {
  const today = berlinParts(now).date;
  const picked = await withTenant(db, tenantId, async (tx) => {
    const [run] = await tx.select().from(automationRuns).where(eq(automationRuns.id, runId));
    if (run?.kind === "remnant")
      throw new AutomationError(
        "Restbestand: Es gibt keine andere Charge – du kannst diese Woche aussetzen oder den Haken am Artikel entfernen.",
      );
    if (!run || !["prepared", "awaiting_approval"].includes(run.status) || !run.batchId)
      throw new AutomationError("Für diesen Lauf lässt sich keine andere Charge mehr wählen.");
    const automation = await getAutomation(tx, tenantId);
    if (automation.pausedAt) throw new AutomationError("Der Automat ist angehalten.");
    const config = mhdWeeklyConfig(automation.config);
    const excluded = [...run.excludedBatchIds, run.batchId];
    const liveDay = berlinParts(liveTime(today, config)).date;
    const candidates = await automationCandidates(tx, today, liveDay > today ? liveDay : today);
    const verdicts = rankCandidates(
      candidates.map(({ description: _d, ...c }) => c),
      config,
      today,
    );
    const best = verdicts.find((v) => !v.excluded && !excluded.includes(v.batchId)) ?? null;
    if (!best)
      throw new AutomationError("Keine weitere passende Charge – du kannst diese Woche aussetzen.");
    return {
      run,
      excluded,
      best,
      verdicts: verdicts.slice(0, 20),
      description: candidates.find((c) => c.batchId === best.batchId)?.description ?? "",
      allowAi: (await aiRunsLeft(tx, now)) > 0,
    };
  });
  const { best } = picked;
  const text = await writeTexts(
    {
      productTitle: best.productTitle,
      description: picked.description,
      percent: best.percent,
      offerPrice: best.offerPrice,
      listPrice: best.listPrice,
      bestBefore: best.bestBefore,
      kind: "mhd",
    },
    picked.allowAi,
  );
  return withTenant(db, tenantId, async (tx) => {
    const [updated] = await tx
      .update(automationRuns)
      .set({
        batchId: best.batchId,
        excludedBatchIds: picked.excluded,
        candidates: picked.verdicts,
        decision: {
          percent: best.percent,
          offerPrice: best.offerPrice,
          listPrice: best.listPrice,
          bestBefore: best.bestBefore,
          lastSaleDay: best.lastSaleDay,
          quantity: best.onHand,
          productTitle: best.productTitle,
        },
        texts: text.texts,
        textSource: text.source,
        textNote: text.note,
        aiMs: text.ms,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(automationRuns.id, runId),
          eq(automationRuns.status, picked.run.status),
          eq(automationRuns.batchId, picked.run.batchId!),
        ),
      )
      .returning();
    if (!updated) throw new AutomationError("Der Lauf hat sich inzwischen geändert – neu laden.");
    const [old] = await tx
      .select({ customImage: campaigns.customImage })
      .from(campaigns)
      .where(eq(campaigns.runId, runId));
    await tx
      .update(campaigns)
      .set({ customImage: null, renderKey: null, renderError: null, updatedAt: sql`now()` })
      .where(eq(campaigns.runId, runId));
    await automationLogEntry(
      tx,
      tenantId,
      updated.automationId,
      `Andere Charge: ${best.productTitle}, Charge ${best.batchNumber} (MHD ${formatBestBefore(best.bestBefore)}), ${best.onHand} Stück, ${formatPrice(best.offerPrice)} statt ${formatPrice(best.listPrice)}. ${
        text.source === "ai"
          ? "Texte von der KI."
          : `Standardtext${text.note ? ` (${text.note})` : ""}.`
      }`,
      { runId, userId, detail: { rank: best.rank, expectedRest: best.expectedRest } },
    );
    return { run: updated, removedImage: old?.customImage ?? null };
  });
}

/** Freigeben (Inhaber, Verwaltung): nur ein Lauf, der wartet */
export async function approveRun(tx: Tx, tenantId: string, runId: string, userId: string) {
  const [run] = await tx
    .update(automationRuns)
    .set({ status: "approved", approvedBy: userId, approvedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(eq(automationRuns.id, runId), eq(automationRuns.status, "awaiting_approval")))
    .returning();
  if (!run) throw new AutomationError("Dieser Lauf wartet nicht (mehr) auf Freigabe.");
  await automationLogEntry(tx, tenantId, run.automationId, "Freigegeben", { runId, userId });
}

/** Ablehnen: der Lauf ist gestoppt, diese Woche gibt es kein Angebot */
export async function rejectRun(tx: Tx, tenantId: string, runId: string, userId: string) {
  const [run] = await tx
    .update(automationRuns)
    .set({ status: "stopped", updatedAt: sql`now()` })
    .where(
      and(
        eq(automationRuns.id, runId),
        inArray(automationRuns.status, ["awaiting_approval", "approved", "prepared"]),
      ),
    )
    .returning();
  if (!run) throw new AutomationError("Dieser Lauf lässt sich nicht mehr ablehnen.");
  await automationLogEntry(tx, tenantId, run.automationId, "Abgelehnt – kein Angebot diese Woche", {
    runId,
    userId,
  });
}

/**
 * Termin von Hand (Sprint M16): Start und letzter Angebotstag eines Laufs, der noch nicht live
 * ist. Der Wochenplan bleibt die Vorgabe; ein verschobener Lauf verfällt erst nach seinem Ende.
 */
export async function rescheduleRun(
  tx: Tx,
  tenantId: string,
  runId: string,
  input: { liveDay: string; liveHour: number; endsOn: string },
  userId: string | null,
  now = new Date(),
): Promise<AutomationRun> {
  const [run] = await tx
    .select()
    .from(automationRuns)
    .where(eq(automationRuns.id, runId))
    .for("update");
  if (!run) throw new AutomationError("Lauf nicht gefunden.");
  if (!["prepared", "awaiting_approval", "approved"].includes(run.status) || !run.decision)
    throw new AutomationError(
      "Dieser Lauf ist schon live oder vorbei – der Termin lässt sich nicht mehr ändern.",
    );
  const problem = scheduleProblem({
    ...input,
    now,
    batchLastSaleDay: run.kind === "mhd" ? run.decision.lastSaleDay : null,
  });
  if (problem) throw new AutomationError(problem);
  const liveAt = berlinHour(input.liveDay, input.liveHour);
  const decision = {
    ...run.decision,
    endsOn: input.endsOn,
    scheduled: true,
    // Restposten und befristeter Rabatt (M19): Banner, Mail und Rabatt bis zum Ende
    ...(run.kind !== "mhd" ? { lastSaleDay: input.endsOn } : {}),
  };
  const [updated] = await tx
    .update(automationRuns)
    .set({ liveAt: liveAt < now ? now : liveAt, decision, updatedAt: sql`now()` })
    .where(eq(automationRuns.id, run.id))
    .returning();
  await automationLogEntry(
    tx,
    tenantId,
    run.automationId,
    `Termin geändert: live ab ${formatBestBefore(input.liveDay)} um ${input.liveHour} Uhr, Ende ${formatBestBefore(input.endsOn)}`,
    { runId: run.id, userId },
  );
  return updated!;
}

// ---------------------------------------------------------------- Angebot selbst anlegen (M18)

export const MANUAL_MIN_PERCENT = 5;

export type ManualTarget =
  | { kind: "mhd"; batchId: string }
  | { kind: "remnant"; productId: string }
  /** Befristeter Rabatt (Sprint M19): danach wieder der alte Preis */
  | { kind: "sale"; productId: string }
  /** Rabattaktion (Sprint M20): befristeter Rabatt auf viele Artikel; Name leer = Vorschlag */
  | { kind: "promotion"; scope: PromotionScope; title?: string };

export interface ManualOfferInput {
  target: ManualTarget;
  percent: number;
  liveDay: string;
  liveHour: number;
  endsOn: string;
}

/** Charge oder Artikel steckt schon in einem offenen oder laufenden Angebot des Automaten? */
async function alreadyOffered(
  tx: Tx,
  automationId: string,
  target: { batchId: string | null; productId: string },
): Promise<boolean> {
  if ((await offeredProducts(tx, automationId)).has(target.productId)) return true;
  if (!target.batchId) return false;
  const [row] = await tx
    .select({ id: automationRuns.id })
    .from(automationRuns)
    .where(
      and(
        eq(automationRuns.automationId, automationId),
        eq(automationRuns.batchId, target.batchId),
        inArray(automationRuns.status, ["prepared", "awaiting_approval", "approved", "live"]),
      ),
    )
    .limit(1);
  return !!row;
}

/**
 * Angebot selbst anlegen (Sprint M18): eine MHD-Charge mit festem Rabatt, ein Restposten (Preis
 * sinkt dauerhaft) oder – seit Sprint M19 – ein befristeter Rabatt auf einen beliebigen Artikel
 * (danach wieder der alte Preis), mit Start und Ende. Der Lauf ist gleich freigegeben und geht wie ein
 * Wochenlauf zur Startzeit live – mit Banner, Prüfung der Shopseite und Angebotsmail. Texte sind
 * die Standardtexte (keine KI). Geht auch, wenn der Automat aus ist; nicht, wenn er angehalten ist.
 */
export async function createManualRun(
  db: Database,
  tenantId: string,
  writeTexts: WriteTexts,
  input: ManualOfferInput,
  userId: string,
  now = new Date(),
): Promise<AutomationRun> {
  const { percent, liveDay, liveHour, endsOn } = input;
  if (!Number.isInteger(percent) || percent < MANUAL_MIN_PERCENT || percent > MAX_OFFER_PERCENT)
    throw new AutomationError(
      `Rabatt: ganze Zahl von ${MANUAL_MIN_PERCENT} bis ${MAX_OFFER_PERCENT} %.`,
    );
  const today = berlinParts(now).date;
  // 1. Prüfen und Werte sammeln
  const plan = await withTenant(db, tenantId, async (tx) => {
    const automation = await getAutomation(tx, tenantId);
    if (automation.pausedAt)
      throw new AutomationError("Der Automat ist angehalten – erst fortsetzen.");
    const config = mhdWeeklyConfig(automation.config);
    if (input.target.kind === "mhd") {
      const { batchId } = input.target;
      const batch = (await automationCandidates(tx, today, liveDay)).find(
        (c) => c.batchId === batchId,
      );
      if (!batch)
        throw new AutomationError(
          "Diese Charge ist nicht frei für ein Angebot (kein MHD, kein Bestand, gesperrt oder schon im Angebot).",
        );
      const last = batchLastSale(batch.bestBefore, config.endDays);
      const problem = scheduleProblem({ liveDay, liveHour, endsOn, now, batchLastSaleDay: last });
      if (problem) throw new AutomationError(problem);
      const [variant] = await tx
        .select({ productId: variants.productId })
        .from(variants)
        .where(eq(variants.id, batch.variantId));
      if (await alreadyOffered(tx, automation.id, { batchId, productId: variant!.productId }))
        throw new AutomationError("Für diesen Artikel gibt es schon ein offenes Angebot.");
      return {
        automation,
        kind: "mhd" as const,
        batchId,
        variantId: null,
        text: {
          productTitle: batch.productTitle,
          description: batch.description,
          percent,
          offerPrice: offerPrice(batch.listPrice, percent),
          listPrice: batch.listPrice,
          bestBefore: batch.bestBefore,
          kind: "mhd" as const,
        },
        decision: {
          percent,
          offerPrice: offerPrice(batch.listPrice, percent),
          listPrice: batch.listPrice,
          bestBefore: batch.bestBefore,
          lastSaleDay: last,
          quantity: batch.onHand,
          productTitle: batch.productTitle,
        },
        note: `Charge ${batch.batchNumber} (MHD ${formatBestBefore(batch.bestBefore)}), ${batch.onHand} Stück`,
      };
    }
    const problem = scheduleProblem({ liveDay, liveHour, endsOn, now, batchLastSaleDay: null });
    if (problem) throw new AutomationError(problem);
    if (input.target.kind === "promotion")
      return {
        automation,
        ...(await planPromotion(tx, automation.id, input.target, percent, endsOn, now)),
      };
    const { productId } = input.target;
    if (input.target.kind === "sale")
      return {
        automation,
        ...(await planSale(tx, automation.id, productId, percent, endsOn, now)),
      };
    const [product] = await tx
      .select({
        title: products.title,
        description: products.description,
        active: products.active,
        reducedAt: products.remnantReducedAt,
        excluded: products.remnantExcluded,
        remnant: products.remnant,
      })
      .from(products)
      .where(eq(products.id, productId));
    if (!product) throw new AutomationError("Artikel nicht gefunden.");
    if (!product.active) throw new AutomationError("Der Artikel ist nicht aktiv.");
    if (product.reducedAt)
      throw new AutomationError("Der Preis dieses Artikels wurde schon gesenkt.");
    if (product.excluded && !product.remnant)
      throw new AutomationError("Der Artikel steht auf „Nie als Restposten“.");
    const [variant] = await tx
      .select({ id: variants.id, price: variants.priceGross })
      .from(variants)
      .where(eq(variants.productId, productId))
      .orderBy(variants.position)
      .limit(1);
    if (!variant) throw new AutomationError("Der Artikel hat keine Variante.");
    const stock = await productStockOf(tx, variant.id);
    if (stock <= 0) throw new AutomationError("Der Artikel hat keinen Bestand.");
    if (await alreadyOffered(tx, automation.id, { batchId: null, productId }))
      throw new AutomationError("Für diesen Artikel gibt es schon ein offenes Angebot.");
    const lowest = (await lowestPrices(tx, [variant.id], { at: now })).get(variant.id);
    const reference = remnantReference(variant.price, lowest);
    const price = remnantPrice(variant.price, lowest, percent);
    return {
      automation,
      kind: "remnant" as const,
      batchId: null,
      variantId: variant.id,
      text: {
        productTitle: product.title,
        description: product.description,
        percent,
        offerPrice: price,
        listPrice: reference,
        bestBefore: null,
        kind: "remnant" as const,
      },
      decision: {
        percent,
        offerPrice: price,
        listPrice: reference,
        bestBefore: null,
        lastSaleDay: endsOn,
        quantity: stock,
        productTitle: product.title,
      },
      note: `${stock} Stück, Preis dauerhaft`,
    };
  });
  // 2. Standardtexte (ohne KI)
  const promotion = "promotion" in plan ? plan.promotion : null;
  const text: TextResult = promotion
    ? { texts: STANDARD_PROMOTION_TEXTS, source: "standard", note: null, ms: null }
    : await writeTexts(plan.text, false);
  // 3. Lauf anlegen – gleich freigegeben
  return withTenant(db, tenantId, async (tx) => {
    const config = mhdWeeklyConfig((await getAutomation(tx, tenantId)).config);
    const liveAt = berlinHour(liveDay, liveHour);
    const created = promotion
      ? await createPromotion(tx, tenantId, { ...promotion, userId })
      : null;
    const [run] = await tx
      .insert(automationRuns)
      .values({
        tenantId,
        automationId: plan.automation.id,
        periodKey: isoWeek(liveDay),
        status: "approved",
        mode: plan.automation.mode,
        kind: plan.kind,
        origin: "manual",
        batchId: plan.batchId,
        variantId: plan.variantId,
        promotionId: created?.id ?? null,
        decision: { ...plan.decision, source: "manual" as const, endsOn, scheduled: true },
        texts: text.texts,
        textSource: text.source,
        textNote: "Selbst angelegt – Standardtext",
        aiMs: text.ms,
        liveAt: liveAt < now ? now : liveAt,
        approvedBy: userId,
        approvedAt: sql`now()`,
      })
      .returning();
    await tx
      .insert(campaigns)
      .values({ tenantId, runId: run!.id, template: config.bannerTemplate })
      .onConflictDoNothing();
    await automationLogEntry(
      tx,
      tenantId,
      plan.automation.id,
      `${promotion ? "Rabattaktion" : `Angebot selbst angelegt (${KIND_NAMES[plan.kind]})`}: ${plan.decision.productTitle}, ${plan.note}, ${promotion ? `−${percent} %` : `${formatPrice(plan.decision.offerPrice)} statt ${formatPrice(plan.decision.listPrice)} (−${percent} %)`}, live ab ${formatBestBefore(liveDay)} um ${liveHour} Uhr bis ${formatBestBefore(endsOn)}`,
      { runId: run!.id, userId },
    );
    return run!;
  });
}

const KIND_NAMES = { mhd: "MHD", remnant: "Restposten", sale: "befristeter Rabatt" } as const;

/** Befristeter Rabatt (Sprint M19) prüfen und vorrechnen – die Preise stehen erst beim Start fest */
async function planSale(
  tx: Tx,
  automationId: string,
  productId: string,
  percent: number,
  endsOn: string,
  now: Date,
) {
  const [product] = await tx
    .select({
      title: products.title,
      description: products.description,
      active: products.active,
      membersOnly: products.membersOnly,
    })
    .from(products)
    .where(eq(products.id, productId));
  if (!product) throw new AutomationError("Artikel nicht gefunden.");
  if (!product.active) throw new AutomationError("Der Artikel ist nicht aktiv.");
  if (product.membersOnly)
    throw new AutomationError("Artikel nur für Mitglieder – das Banner sähe jeder.");
  const [variant] = await tx
    .select({ id: variants.id, price: variants.priceGross })
    .from(variants)
    .where(eq(variants.productId, productId))
    .orderBy(variants.position)
    .limit(1);
  if (!variant) throw new AutomationError("Der Artikel hat keine Variante.");
  const stock = await productStockOf(tx, variant.id);
  if (stock <= 0) throw new AutomationError("Der Artikel hat keinen Bestand.");
  if (await alreadyOffered(tx, automationId, { batchId: null, productId }))
    throw new AutomationError("Für diesen Artikel gibt es schon ein offenes Angebot.");
  const lowest = (await lowestPrices(tx, [variant.id], { at: now })).get(variant.id);
  const reference = saleReference(variant.price, lowest);
  const price = salePrice(variant.price, lowest, percent);
  if (price <= 0) throw new AutomationError("Der Rabatt ist zu hoch – kein Preis über 0 €.");
  return {
    kind: "sale" as const,
    batchId: null,
    variantId: variant.id,
    text: {
      productTitle: product.title,
      description: product.description,
      percent,
      offerPrice: price,
      listPrice: reference,
      bestBefore: null,
      kind: "sale" as const,
    },
    decision: {
      percent,
      offerPrice: price,
      listPrice: reference,
      bestBefore: null,
      lastSaleDay: endsOn,
      quantity: stock,
      productTitle: product.title,
    },
    note: `${stock} Stück, danach wieder der alte Preis`,
  };
}

/** Preis und Tiefstpreis des Artikels, der für Banner und Prüfung der Aktion steht */
async function planPromotion(
  tx: Tx,
  automationId: string,
  target: { scope: PromotionScope; title?: string },
  percent: number,
  endsOn: string,
  now: Date,
) {
  const selection = await selectPromotion(tx, automationId, target.scope).catch((error) => {
    throw error instanceof SaleError ? new AutomationError(error.message) : error;
  });
  const title = target.title?.trim() || selection.title;
  if (title.length > PROMOTION_TITLE_MAX)
    throw new AutomationError(`Name der Aktion: höchstens ${PROMOTION_TITLE_MAX} Zeichen.`);
  if (/[{}]/.test(title))
    throw new AutomationError("Name der Aktion: bitte ohne geschweifte Klammern.");
  const skipped = skippedText(selection.skipped);
  const lead = promotionLead(selection.included);
  if (!lead)
    throw new AutomationError(
      `Kein Artikel für die Aktion übrig${skipped ? ` (${skipped})` : ""}.`,
    );
  const [variant] = await tx
    .select({ price: variants.priceGross })
    .from(variants)
    .where(eq(variants.id, lead.variantId));
  const lowest = (await lowestPrices(tx, [lead.variantId], { at: now })).get(lead.variantId);
  const offer = salePrice(variant!.price, lowest, percent);
  const reference = saleReference(variant!.price, lowest);
  const articles = selection.included.length;
  return {
    kind: "sale" as const,
    batchId: null,
    variantId: lead.variantId,
    promotion: {
      title,
      scope: target.scope.by,
      productIds: selection.included.map((p) => p.productId),
    },
    text: {
      productTitle: title,
      description: "",
      percent,
      offerPrice: offer,
      listPrice: reference,
      bestBefore: null,
      kind: "sale" as const,
    },
    decision: {
      percent,
      offerPrice: offer,
      listPrice: reference,
      bestBefore: null,
      lastSaleDay: endsOn,
      quantity: selection.included.reduce((n, p) => n + p.stock, 0),
      productTitle: title,
      articles,
      ...(skipped ? { skipped } : {}),
    },
    note: `${articleCount(articles)}${skipped ? ` (nicht dabei: ${skipped})` : ""}`,
  };
}

/**
 * Befristeten Rabatt eines Laufs vorzeitig beenden (Knopf „Rabatt beenden“): sofort wieder der
 * normale Preis, Banner weg, Lauf beendet mit Ergebnis
 */
export async function endSaleRun(
  tx: Tx,
  tenantId: string,
  runId: string,
  userId: string | null,
): Promise<void> {
  const [run] = await tx
    .select()
    .from(automationRuns)
    .where(eq(automationRuns.id, runId))
    .for("update");
  if (!run || run.kind !== "sale") throw new AutomationError("Lauf nicht gefunden.");
  if (run.status !== "live" || !(run.saleId || run.promotionId))
    throw new AutomationError("Dieser Rabatt läuft nicht (mehr).");
  await endRunSales(tx, run, "manual");
  const result = await runResult(tx, run.id);
  await tx
    .update(automationRuns)
    .set({ status: "ended", result, updatedAt: sql`now()` })
    .where(eq(automationRuns.id, run.id));
  await automationLogEntry(
    tx,
    tenantId,
    run.automationId,
    `${run.promotionId ? "Rabattaktion von Hand beendet – wieder die normalen Preise" : "Befristeter Rabatt von Hand beendet – wieder der normale Preis"}. Ergebnis: ${formatRunResult(result)}`,
    { runId: run.id, userId, detail: { ...result } },
  );
}

/** Ziele offener Läufe anderer Wochen: Charge und Artikel sind schon verplant (Sprint M16) */
async function plannedTargets(
  tx: Tx,
  automationId: string,
  period: string,
): Promise<{ batchIds: Set<string>; productIds: Set<string> }> {
  const rows = await tx
    .select({ batchId: automationRuns.batchId, productId: variants.productId })
    .from(automationRuns)
    .leftJoin(stockBatches, eq(stockBatches.id, automationRuns.batchId))
    .leftJoin(
      variants,
      eq(variants.id, sql`coalesce(${stockBatches.variantId}, ${automationRuns.variantId})`),
    )
    .where(
      and(
        eq(automationRuns.automationId, automationId),
        inArray(automationRuns.status, ["prepared", "awaiting_approval", "approved"]),
        // Andere Wochen – und selbst angelegte Angebote (M18) auch in dieser Woche
        sql`(${automationRuns.periodKey} <> ${period} or ${automationRuns.origin} = 'manual')`,
      ),
    );
  // Geplante Rabattaktionen (Sprint M20): alle ihre Artikel
  const promoted = await tx
    .select({ productId: salePromotionProducts.productId })
    .from(automationRuns)
    .innerJoin(
      salePromotionProducts,
      eq(salePromotionProducts.promotionId, automationRuns.promotionId),
    )
    .where(
      and(
        eq(automationRuns.automationId, automationId),
        inArray(automationRuns.status, ["prepared", "awaiting_approval", "approved"]),
      ),
    );
  return {
    batchIds: new Set(rows.flatMap((r) => (r.batchId ? [r.batchId] : []))),
    productIds: new Set([...rows, ...promoted].flatMap((r) => (r.productId ? [r.productId] : []))),
  };
}

/**
 * Freigegebene Läufe zur Live-Zeit starten, liegengebliebene Freigaben verfallen lassen und
 * beendete Angebote abschließen. Gibt die Zahl der Änderungen zurück.
 */
export async function advanceRuns(tx: Tx, tenantId: string, now = new Date()): Promise<number> {
  const automation = await getAutomation(tx, tenantId);
  const [locked] = await tx
    .select()
    .from(automations)
    .where(eq(automations.id, automation.id))
    .for("update");
  if (locked!.pausedAt) return 0;
  const config = mhdWeeklyConfig(locked!.config);
  const today = berlinParts(now).date;
  const period = isoWeek(today);
  let changed = 0;
  // Nicht rechtzeitig freigegeben: Woche vorbei – mit eigenem Termin erst nach dessen Ende
  const stale = await tx
    .update(automationRuns)
    .set({ status: "skipped", updatedAt: sql`now()` })
    .where(
      and(
        eq(automationRuns.automationId, automation.id),
        inArray(automationRuns.status, ["awaiting_approval", "approved"]),
        sql`case when (${automationRuns.decision}->>'scheduled')::boolean is true
          then ${automationRuns.decision}->>'endsOn' < ${today}
          else ${automationRuns.periodKey} < ${period} end`,
      ),
    )
    .returning({ id: automationRuns.id });
  for (const r of stale)
    await automationLogEntry(
      tx,
      tenantId,
      automation.id,
      "Nicht rechtzeitig freigegeben – verfallen",
      {
        runId: r.id,
      },
    );
  changed += stale.length;
  // Live gehen
  const due = await tx
    .select()
    .from(automationRuns)
    .where(
      and(
        eq(automationRuns.automationId, automation.id),
        eq(automationRuns.status, "approved"),
        sql`${automationRuns.liveAt} <= ${now.toISOString()}::timestamptz`,
      ),
    )
    .for("update", { skipLocked: true });
  for (const run of due) {
    if (run.kind === "remnant") {
      changed += await goLiveRemnant(tx, tenantId, automation.id, run, config, now);
      continue;
    }
    if (run.kind === "sale" && run.promotionId) {
      changed += await goLivePromotion(
        tx,
        tenantId,
        automation.id,
        { ...run, promotionId: run.promotionId },
        config,
        now,
      );
      continue;
    }
    if (run.kind === "sale") {
      changed += await goLiveSale(tx, tenantId, automation.id, run, config, now);
      continue;
    }
    try {
      // Sicherungspunkt: scheitert der Start, bleibt der Rest der Transaktion
      // Wochenangebot (Sprint 6): endet spätestens am Tag vor dem nächsten Live-Tag
      const week = berlinParts(run.liveAt ?? now).date;
      const offer = await tx.transaction((inner) =>
        startBatchOffer(
          inner,
          tenantId,
          {
            batchId: run.batchId!,
            // Selbst angelegt (M18): fester Rabatt statt der Stufen nach Restlaufzeit
            steps:
              run.origin === "manual" && run.decision
                ? [{ percent: run.decision.percent, daysLeft: null }]
                : config.steps,
            endDays: config.endDays,
            until: run.decision?.endsOn ?? weekOfferEnd(week, config),
            userId: run.approvedBy,
          },
          today,
        ),
      );
      const mailAt = run.decision?.scheduled
        ? scheduledMailAt(run.liveAt ?? now, config)
        : mailTime(week, config);
      await tx
        .update(automationRuns)
        .set({
          status: "live",
          batchOfferId: offer.id,
          mailAt: mailAt < now ? now : mailAt,
          updatedAt: sql`now()`,
        })
        .where(eq(automationRuns.id, run.id));
      await automationLogEntry(
        tx,
        tenantId,
        automation.id,
        `Live: Angebot läuft bis ${formatBestBefore(offer.endsOn)}, heute ${offer.percent} % günstiger`,
        { runId: run.id },
      );
    } catch (error) {
      if (!(error instanceof OfferError) && run.batchId) throw error;
      const message = error instanceof Error ? error.message : "Charge fehlt.";
      await tx
        .update(automationRuns)
        .set({ status: "failed", error: message, updatedAt: sql`now()` })
        .where(eq(automationRuns.id, run.id));
      await automationLogEntry(tx, tenantId, automation.id, `Fehlgeschlagen: ${message}`, {
        runId: run.id,
      });
    }
    changed++;
  }
  // Angebot vorbei (abgelaufen, ausverkauft, von Hand beendet): Lauf beendet
  const live = await tx
    .select({
      id: automationRuns.id,
      offerId: automationRuns.batchOfferId,
      saleId: automationRuns.saleId,
      promotionId: automationRuns.promotionId,
      kind: automationRuns.kind,
      decision: automationRuns.decision,
      variantId: automationRuns.variantId,
    })
    .from(automationRuns)
    .where(and(eq(automationRuns.automationId, automation.id), eq(automationRuns.status, "live")));
  for (const run of live) {
    if (run.kind === "sale") {
      // Befristeter Rabatt: endet von selbst um Mitternacht nach dem letzten Tag – der normale
      // Preis gilt dann ohne Zutun wieder; hier nur der Lauf
      if (await runSaleIsActive(tx, run, now)) {
        if (run.promotionId)
          await keepPromotionLead(tx, { ...run, promotionId: run.promotionId }, now);
        continue;
      }
      const result = await runResult(tx, run.id);
      await tx
        .update(automationRuns)
        .set({ status: "ended", result, updatedAt: sql`now()` })
        .where(eq(automationRuns.id, run.id));
      await automationLogEntry(
        tx,
        tenantId,
        automation.id,
        `${run.promotionId ? "Rabattaktion vorbei – wieder die normalen Preise" : "Befristeter Rabatt vorbei – wieder der normale Preis"}. Ergebnis: ${formatRunResult(result)}`,
        { runId: run.id, detail: { ...result } },
      );
      changed++;
      continue;
    }
    if (run.kind === "remnant") {
      // Restbestand: der Preis bleibt gesenkt, nur die Werbewoche endet (oder der Rest ist weg)
      const rest = run.variantId ? await productStockOf(tx, run.variantId) : 0;
      const over = !run.decision || today > run.decision.lastSaleDay;
      if (!over && rest > 0) continue;
      const result = await runResult(tx, run.id);
      await tx
        .update(automationRuns)
        .set({ status: "ended", result, updatedAt: sql`now()` })
        .where(eq(automationRuns.id, run.id));
      await automationLogEntry(
        tx,
        tenantId,
        automation.id,
        `Werbewoche für den Restbestand beendet (${rest > 0 ? "Woche vorbei" : "ausverkauft"}), der Preis bleibt gesenkt. Ergebnis: ${formatRunResult(result)}`,
        { runId: run.id, detail: { ...result } },
      );
      changed++;
      continue;
    }
    const offer = run.offerId ? await getOffer(tx, run.offerId, today) : null;
    if (offer?.active) continue;
    const result = await runResult(tx, run.id);
    await tx
      .update(automationRuns)
      .set({ status: "ended", result, updatedAt: sql`now()` })
      .where(eq(automationRuns.id, run.id));
    const why =
      offer?.endReason === "sold_out"
        ? "ausverkauft"
        : offer?.endReason === "manual"
          ? "von Hand beendet"
          : "abgelaufen";
    await automationLogEntry(
      tx,
      tenantId,
      automation.id,
      `Angebot beendet (${why}). Ergebnis: ${formatRunResult(result)}`,
      { runId: run.id, detail: { ...result } },
    );
    changed++;
  }
  return changed;
}

/** Bestand aller Varianten des Artikels dieser Variante */
async function productStockOf(tx: Tx, variantId: string): Promise<number> {
  const [row] = await tx.execute<{ stock: number }>(sql`
    select coalesce(sum(greatest(s.on_hand, 0)), 0)::int as stock
    from stock_levels s join variants v on v.id = s.variant_id
    where v.product_id = (select product_id from variants where id = ${variantId})`);
  return Number(row?.stock ?? 0);
}

/** Restbestand live: Preis senken, Lauf live, Mail-Zeit setzen – scheitert es, Lauf fehlgeschlagen */
async function goLiveRemnant(
  tx: Tx,
  tenantId: string,
  automationId: string,
  run: AutomationRun,
  config: MhdWeeklyConfig,
  now: Date,
): Promise<number> {
  try {
    const [variant] = run.variantId
      ? await tx
          .select({ productId: variants.productId })
          .from(variants)
          .where(eq(variants.id, run.variantId))
      : [];
    if (!variant || !run.decision) throw new RemnantError("Artikel nicht gefunden.");
    const previousPrices = await tx.transaction((inner) =>
      applyRemnant(inner, variant.productId, run.decision!.percent, now),
    );
    const prices = await variantPrices(tx, variant.productId);
    const week = berlinParts(run.liveAt ?? now).date;
    const mailAt = run.decision.scheduled
      ? scheduledMailAt(run.liveAt ?? now, config)
      : mailTime(week, config);
    await tx
      .update(automationRuns)
      .set({
        status: "live",
        decision: {
          ...run.decision,
          offerPrice: prices[run.variantId!] ?? run.decision.offerPrice,
          previousPrices,
        },
        mailAt: mailAt < now ? now : mailAt,
        updatedAt: sql`now()`,
      })
      .where(eq(automationRuns.id, run.id));
    await automationLogEntry(
      tx,
      tenantId,
      automationId,
      `Live: Preis von ${run.decision.productTitle} dauerhaft gesenkt auf ${formatPrice(prices[run.variantId!] ?? run.decision.offerPrice)} (−${run.decision.percent} % vom Tiefstpreis der letzten 30 Tage), Banner bis ${formatBestBefore(run.decision.lastSaleDay)}`,
      { runId: run.id },
    );
  } catch (error) {
    if (!(error instanceof RemnantError)) throw error;
    await tx
      .update(automationRuns)
      .set({ status: "failed", error: error.message, updatedAt: sql`now()` })
      .where(eq(automationRuns.id, run.id));
    await automationLogEntry(tx, tenantId, automationId, `Fehlgeschlagen: ${error.message}`, {
      runId: run.id,
    });
  }
  return 1;
}

/** Befristeter Rabatt live (Sprint M19): Rabatt anlegen, Preise festhalten, Lauf live */
async function goLiveSale(
  tx: Tx,
  tenantId: string,
  automationId: string,
  run: AutomationRun,
  config: MhdWeeklyConfig,
  now: Date,
): Promise<number> {
  try {
    const [variant] = run.variantId
      ? await tx
          .select({ productId: variants.productId })
          .from(variants)
          .where(eq(variants.id, run.variantId))
      : [];
    if (!variant || !run.decision) throw new SaleError("Artikel nicht gefunden.");
    const decision = run.decision;
    const sale = await tx.transaction((inner) =>
      startSale(
        inner,
        tenantId,
        {
          productId: variant.productId,
          percent: decision.percent,
          endsOn: decision.endsOn ?? decision.lastSaleDay,
          userId: run.approvedBy,
        },
        now,
      ),
    );
    const shown = sale.prices.get(run.variantId!) ?? [...sale.prices.values()][0]!;
    const mailAt = scheduledMailAt(run.liveAt ?? now, config);
    await tx
      .update(automationRuns)
      .set({
        status: "live",
        saleId: sale.id,
        decision: { ...decision, offerPrice: shown.price, listPrice: shown.reference },
        mailAt: mailAt < now ? now : mailAt,
        updatedAt: sql`now()`,
      })
      .where(eq(automationRuns.id, run.id));
    await automationLogEntry(
      tx,
      tenantId,
      automationId,
      `Live: befristeter Rabatt auf ${decision.productTitle} – ${formatPrice(shown.price)} statt ${formatPrice(shown.reference)} (−${decision.percent} % vom Tiefstpreis der letzten 30 Tage) bis ${formatBestBefore(sale.endsOn)}, danach wieder der normale Preis`,
      { runId: run.id },
    );
  } catch (error) {
    if (!(error instanceof SaleError)) throw error;
    await tx
      .update(automationRuns)
      .set({ status: "failed", error: error.message, updatedAt: sql`now()` })
      .where(eq(automationRuns.id, run.id));
    await automationLogEntry(tx, tenantId, automationId, `Fehlgeschlagen: ${error.message}`, {
      runId: run.id,
    });
  }
  return 1;
}

/**
 * Rabattaktion live (Sprint M20): Artikel noch einmal prüfen, jedem seinen Rabatt geben, Lauf live.
 * Wer inzwischen ausfällt (ohne Bestand, schon im Angebot …), bleibt weg und steht im Protokoll.
 */
async function goLivePromotion(
  tx: Tx,
  tenantId: string,
  automationId: string,
  run: AutomationRun & { promotionId: string },
  config: MhdWeeklyConfig,
  now: Date,
): Promise<number> {
  try {
    if (!run.decision) throw new SaleError("Aktion ohne Angaben.");
    const decision = run.decision;
    const endsOn = decision.endsOn ?? decision.lastSaleDay;
    const { started, skipped, sales } = await tx.transaction(async (inner) => {
      const selection = await lockPromotion(inner, automationId, run.id, run.promotionId);
      const sales = await startPromotionSales(
        inner,
        tenantId,
        {
          productIds: selection.included.map((p) => p.productId),
          percent: decision.percent,
          endsOn,
          userId: run.approvedBy,
          promotionId: run.promotionId,
        },
        now,
      );
      const started = selection.included.filter((p) => sales.has(p.productId));
      const skipped = skippedText(selection.skipped);
      if (started.length === 0)
        throw new SaleError(
          `Kein Artikel der Aktion ist noch verfügbar${skipped ? ` (${skipped})` : ""}.`,
        );
      return { started, skipped, sales };
    });
    const lead = promotionLead(started)!;
    const sale = sales.get(lead.productId)!;
    const shownVariant = sale.prices.has(lead.variantId)
      ? lead.variantId
      : [...sale.prices.keys()][0]!;
    const shown = sale.prices.get(shownVariant)!;
    const mailAt = scheduledMailAt(run.liveAt ?? now, config);
    await tx
      .update(automationRuns)
      .set({
        status: "live",
        variantId: shownVariant,
        saleId: sale.id,
        decision: {
          ...decision,
          offerPrice: shown.price,
          listPrice: shown.reference,
          quantity: started.reduce((n, p) => n + p.stock, 0),
          articles: started.length,
        },
        mailAt: mailAt < now ? now : mailAt,
        updatedAt: sql`now()`,
      })
      .where(eq(automationRuns.id, run.id));
    await automationLogEntry(
      tx,
      tenantId,
      automationId,
      `Live: Rabattaktion ${decision.productTitle} – ${decision.percent} % auf ${articleCount(started.length)}, je vom Tiefstpreis der letzten 30 Tage, bis ${formatBestBefore(endsOn)}, danach wieder die normalen Preise${skipped ? `. Beim Start nicht dabei: ${skipped}` : ""}`,
      { runId: run.id },
    );
  } catch (error) {
    if (!(error instanceof SaleError)) throw error;
    await tx
      .update(automationRuns)
      .set({ status: "failed", error: error.message, updatedAt: sql`now()` })
      .where(eq(automationRuns.id, run.id));
    await automationLogEntry(tx, tenantId, automationId, `Fehlgeschlagen: ${error.message}`, {
      runId: run.id,
    });
  }
  return 1;
}

/**
 * Der Artikel, der für Bannerbild und Prüfung steht, ist ausverkauft, deaktiviert oder gelöscht:
 * ein anderer kaufbarer Artikel der laufenden Aktion übernimmt. Ohne Ersatz bleibt es dabei.
 */
async function keepPromotionLead(
  tx: Tx,
  run: {
    id: string;
    promotionId: string;
    variantId: string | null;
    decision: AutomationRun["decision"];
  },
  now: Date,
): Promise<void> {
  const list = await runningPromotionProducts(tx, run.promotionId, now);
  if (!run.decision || list.length === 0) return;
  if (run.variantId) {
    const [current] = await tx
      .select({ productId: variants.productId })
      .from(variants)
      .where(eq(variants.id, run.variantId));
    if (current && list.some((p) => p.productId === current.productId)) return;
  }
  const lead = promotionLead(list)!;
  const sale = (await activeSales(tx, [lead.productId], now)).get(lead.productId);
  const entry = sale
    ? ([...sale.prices].find(([id]) => id === lead.variantId) ?? [...sale.prices][0])
    : undefined;
  if (!sale || !entry) return;
  await tx
    .update(automationRuns)
    .set({
      variantId: entry[0],
      saleId: sale.id,
      decision: { ...run.decision, offerPrice: entry[1].price, listPrice: entry[1].reference },
      updatedAt: sql`now()`,
    })
    .where(eq(automationRuns.id, run.id));
}

/**
 * Ergebnis eines Laufs (Sprint 6): verkaufte Angebotsstücke und Umsatz (ohne Stornos), Rest der
 * Charge, Abmeldungen vom Newsletter seit dem Start der Angebotsmail.
 */
export async function runResult(tx: Tx, runId: string): Promise<RunResult> {
  const [row] = await tx.execute<{
    sold: number;
    revenue: number;
    rest: number;
    unsubscribes: number | null;
  }>(sql`
    select
      coalesce((select sum(oi.quantity) from order_items oi join orders o on o.id = oi.order_id
        where o.status <> 'cancelled' and (
          (r.kind = 'mhd' and oi.batch_offer_id = r.batch_offer_id)
          or (r.kind = 'remnant' and o.created_at >= r.live_at and oi.variant_id in (
            select v.id from variants v where v.product_id = rv.product_id))
          or (r.kind = 'sale' and exists (
            select 1 from product_sales ps join variants v on v.product_id = ps.product_id
            where (ps.promotion_id = r.promotion_id or ps.id = r.sale_id) and v.id = oi.variant_id
              and o.created_at >= ps.starts_at
              and o.created_at < coalesce(ps.ended_at, ps.ends_at))))), 0)::int as sold,
      coalesce((select sum(oi.quantity * oi.unit_price) from order_items oi
        join orders o on o.id = oi.order_id
        where o.status <> 'cancelled' and (
          (r.kind = 'mhd' and oi.batch_offer_id = r.batch_offer_id)
          or (r.kind = 'remnant' and o.created_at >= r.live_at and oi.variant_id in (
            select v.id from variants v where v.product_id = rv.product_id))
          or (r.kind = 'sale' and exists (
            select 1 from product_sales ps join variants v on v.product_id = ps.product_id
            where (ps.promotion_id = r.promotion_id or ps.id = r.sale_id) and v.id = oi.variant_id
              and o.created_at >= ps.starts_at
              and o.created_at < coalesce(ps.ended_at, ps.ends_at))))), 0)::int as revenue,
      case when r.kind in ('remnant', 'sale') then
        coalesce((select sum(greatest(s.on_hand, 0)) from stock_levels s
          join variants v on v.id = s.variant_id
          where case when r.promotion_id is null then v.product_id = rv.product_id
            else v.product_id in (select ps.product_id from product_sales ps
              where ps.promotion_id = r.promotion_id) end), 0)::int
      else
        coalesce((select greatest(b.on_hand, 0) from stock_batches b where b.id = r.batch_id), 0)::int
      end as rest,
      case when nc.started_at is null then null else
        (select count(*)::int from newsletter_subscribers s where s.unsubscribed_at >= nc.started_at)
      end as unsubscribes
    from automation_runs r
    left join variants rv on rv.id = r.variant_id
    left join campaigns c on c.run_id = r.id
    left join newsletter_campaigns nc on nc.automation_campaign_id = c.id
    where r.id = ${runId}`);
  return {
    sold: Number(row?.sold ?? 0),
    revenue: Number(row?.revenue ?? 0),
    rest: Number(row?.rest ?? 0),
    unsubscribes:
      row?.unsubscribes === null || row?.unsubscribes === undefined
        ? null
        : Number(row.unsubscribes),
  };
}

/** Worker: Firmen, bei denen der Automat etwas tun könnte (über alle Firmen, SECURITY DEFINER) */
export async function automationTenants(db: Executor): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(sql`select automation_tenants() as id`);
  return rows.map((r) => r.id);
}
