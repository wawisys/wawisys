import { and, desc, eq, gt, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { withTenant, type Database, type Executor, type Tx } from "../client.js";
import { addDays, berlinToday, formatBestBefore } from "../batch-rules.js";
import { formatPrice, variantLabel } from "../catalog-rules.js";
import {
  berlinParts,
  configProblem,
  dayInWeek,
  isoWeek,
  mhdWeeklyConfig,
  MODE_LABELS,
  OPEN_RUN_STATUSES,
  rankCandidates,
  reached,
  type AutomationMode,
  type BatchCandidate,
  type MhdWeeklyConfig,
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
  stockBatches,
  stockMovements,
  user,
  variants,
  warehouses,
} from "../schema/index.js";
import { activeOffers, endBatchOffer, getOffer, OfferError, startBatchOffer } from "./offers.js";
import { tenantLimits } from "./limits.js";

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
  listPrice: number;
  bestBefore: string;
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
    .returning({ id: automationRuns.id, offerId: automationRuns.batchOfferId });
  for (const run of open) if (run.offerId) await endBatchOffer(tx, run.offerId);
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
        eq(stockBatches.counted, true),
        isNotNull(stockBatches.bestBefore),
        gt(stockBatches.onHand, 0),
        gte(stockBatches.bestBefore, today),
        eq(products.active, true),
        eq(products.expiryType, "best_before"),
      ),
    );
  // Varianten mit laufendem Angebot kommen nicht infrage (eins je Artikel)
  const running = await activeOffers(tx, [...new Set(rows.map((r) => r.variantId))], today);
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
  const day = dayInWeek(date, config.liveDay);
  // Stunde in Berlin → UTC: Versatz des Tages aus Intl
  const guess = new Date(`${day}T${String(config.liveHour).padStart(2, "0")}:00:00Z`);
  const shift = berlinParts(guess).hour - config.liveHour;
  return new Date(guess.getTime() - ((shift + 24) % 24) * 3_600_000);
}

/**
 * Lauf dieser Woche vorbereiten. `force` = „Testlauf jetzt“ (auch vor der Zeit und wenn der
 * Automat aus ist). Gibt den Lauf zurück oder null, wenn es für die Woche schon einen gibt bzw.
 * noch nichts zu tun ist.
 */
export async function prepareRun(
  db: Database,
  tenantId: string,
  writeTexts: WriteTexts,
  {
    now = new Date(),
    force = false,
    userId = null,
  }: { now?: Date; force?: boolean; userId?: string | null } = {},
): Promise<AutomationRun | null> {
  const today = berlinParts(now).date;
  const period = isoWeek(today);
  // 1. Lauf anlegen – eindeutig je Woche, ein zweiter Start bekommt nichts
  const claimed = await withTenant(db, tenantId, async (tx) => {
    const automation = await getAutomation(tx, tenantId);
    if (automation.pausedAt) {
      if (force) throw new AutomationError("Der Automat ist angehalten – erst fortsetzen.");
      return null;
    }
    const config = mhdWeeklyConfig(automation.config);
    if (!force && (!automation.enabled || !reached(now, config.prepareDay, config.prepareHour)))
      return null;
    const [run] = await tx
      .insert(automationRuns)
      .values({ tenantId, automationId: automation.id, periodKey: period, mode: automation.mode })
      .onConflictDoNothing({ target: [automationRuns.automationId, automationRuns.periodKey] })
      .returning();
    if (!run) {
      if (force) throw new AutomationError("Für diese Woche gibt es schon einen Lauf.");
      return null;
    }
    await automationLogEntry(
      tx,
      tenantId,
      automation.id,
      force ? "Testlauf gestartet" : "Lauf gestartet",
      {
        runId: run.id,
        userId,
      },
    );
    const candidates = await automationCandidates(tx, today);
    const verdicts = rankCandidates(
      candidates.map(({ description: _d, ...c }) => c),
      config,
      today,
    );
    const best = verdicts.find((v) => !v.excluded) ?? null;
    const description = best
      ? (candidates.find((c) => c.batchId === best.batchId)?.description ?? "")
      : "";
    return {
      automation,
      config,
      run,
      verdicts: verdicts.slice(0, 20),
      best,
      description,
      allowAi: best ? (await aiRunsLeft(tx, now)) > 0 : false,
    };
  });
  if (!claimed) return null;
  const { automation, config, run, verdicts, best } = claimed;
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
          ? "Keine Charge mit MHD im Shop – kein Angebot diese Woche"
          : `Keine passende Charge – ${verdicts.length} geprüft, kein Angebot diese Woche`,
        { runId: run.id },
      );
      return done!;
    });
  }
  // 2. Texte – außerhalb der Transaktion, die KI kann dauern
  const text = await writeTexts(
    {
      productTitle: best.productTitle,
      description: claimed.description,
      percent: best.percent,
      offerPrice: best.offerPrice,
      listPrice: best.listPrice,
      bestBefore: best.bestBefore,
    },
    claimed.allowAi,
  );
  // 3. Ergebnis – inzwischen angehalten? Dann bleibt der Lauf gestoppt
  return withTenant(db, tenantId, async (tx) => {
    const [current] = await tx
      .select()
      .from(automationRuns)
      .where(eq(automationRuns.id, run.id))
      .for("update");
    if (!current || current.status !== "planned") return current ?? null;
    const status: RunStatus =
      automation.mode === "preview"
        ? "prepared"
        : automation.mode === "approval"
          ? "awaiting_approval"
          : "approved";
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
      `Vorschlag: ${best.productTitle}, Charge ${best.batchNumber} (MHD ${formatBestBefore(best.bestBefore)}), ${best.onHand} Stück, ${formatPrice(best.offerPrice)} statt ${formatPrice(best.listPrice)}. ${
        text.source === "ai"
          ? "Texte von der KI."
          : `Standardtext${text.note ? ` (${text.note})` : ""}.`
      } ${status === "prepared" ? "Nur Vorschau." : status === "awaiting_approval" ? "Wartet auf Freigabe." : "Vollautomatisch freigegeben."}`,
      { runId: run.id, detail: { rank: best.rank, expectedRest: best.expectedRest } },
    );
    return done!;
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
  const period = isoWeek(berlinParts(now).date);
  let changed = 0;
  // Nicht rechtzeitig freigegeben: Woche vorbei
  const stale = await tx
    .update(automationRuns)
    .set({ status: "skipped", updatedAt: sql`now()` })
    .where(
      and(
        eq(automationRuns.automationId, automation.id),
        inArray(automationRuns.status, ["awaiting_approval", "approved"]),
        lt(automationRuns.periodKey, period),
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
    try {
      // Sicherungspunkt: scheitert der Start, bleibt der Rest der Transaktion
      const offer = await tx.transaction((inner) =>
        startBatchOffer(inner, tenantId, {
          batchId: run.batchId!,
          steps: config.steps,
          endDays: config.endDays,
          userId: run.approvedBy,
        }),
      );
      await tx
        .update(automationRuns)
        .set({ status: "live", batchOfferId: offer.id, updatedAt: sql`now()` })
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
    .select({ id: automationRuns.id, offerId: automationRuns.batchOfferId })
    .from(automationRuns)
    .where(and(eq(automationRuns.automationId, automation.id), eq(automationRuns.status, "live")));
  for (const run of live) {
    const offer = run.offerId ? await getOffer(tx, run.offerId) : null;
    if (offer?.active) continue;
    await tx
      .update(automationRuns)
      .set({ status: "ended", updatedAt: sql`now()` })
      .where(eq(automationRuns.id, run.id));
    const why =
      offer?.endReason === "sold_out"
        ? "ausverkauft"
        : offer?.endReason === "manual"
          ? "von Hand beendet"
          : "abgelaufen";
    await automationLogEntry(tx, tenantId, automation.id, `Angebot beendet (${why})`, {
      runId: run.id,
    });
    changed++;
  }
  return changed;
}

/** Worker: Firmen, bei denen der Automat etwas tun könnte (über alle Firmen, SECURITY DEFINER) */
export async function automationTenants(db: Executor): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(sql`select automation_tenants() as id`);
  return rows.map((r) => r.id);
}

/** Ein Takt für eine Firma: vorbereiten, wenn fällig, dann Läufe weiterschalten */
export async function automationTick(
  db: Database,
  tenantId: string,
  writeTexts: WriteTexts,
  now = new Date(),
): Promise<void> {
  await prepareRun(db, tenantId, writeTexts, { now });
  await withTenant(db, tenantId, (tx) => advanceRuns(tx, tenantId, now));
}
