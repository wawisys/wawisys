import { and, asc, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { formatPrice } from "../catalog-rules.js";
import {
  jobs,
  orders,
  sellingPlans,
  subscriptionCancellations,
  subscriptionContracts,
  subscriptionCycles,
  subscriptionEvents,
  subscriptionLines,
  user,
  variants,
} from "../schema/index.js";
import { atBerlinDay, cancellationEffectiveAfter } from "../subscription-rules.js";
import { enqueueOrderMails } from "./orders.js";
import type { SubscriptionContract } from "./subscription-contracts.js";
import {
  changeInterval,
  pauseSubscription,
  PortalError,
  portalOptions,
  rescheduleNextDelivery,
} from "./subscription-portal.js";
import {
  enqueueSubscriptionMail,
  planRenewals,
  renewalQuote,
  type PlannerResult,
} from "./subscription-renewals.js";
import { recordSubscriptionEvent } from "./subscription-events.js";

/*
 * Abos im Admin (Sprint S5): Liste, Detail, Kennzahlen und Aktionen, die nur der Händler hat –
 * fortsetzen, kündigen durch den Shop, Kündigungen prüfen, Verlängerung jetzt auslösen,
 * Bestätigung erneut senden. Änderungen, die auch der Kunde kann, laufen über die Funktionen des
 * Kundenportals mit `{ by: "merchant" }`. Alle Funktionen erwarten withTenant.
 */

export const SUBSCRIPTION_STATUSES = ["active", "paused", "cancelled", "ended", "failed"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export interface SubscriptionFilter {
  /** Abo-Nummer, E-Mail, Name oder Artikel */
  q?: string;
  status?: SubscriptionStatus;
  planId?: string;
  /** Nächster Termin in so vielen Tagen (0 = heute) */
  dueWithinDays?: number;
  /** Nur Abos mit ungeprüfter Kündigung */
  review?: boolean;
}

export interface SubscriptionRow {
  id: string;
  number: number;
  /** Kunde im Admin (Kunden → …); null, wenn gelöscht */
  customerId: string | null;
  status: SubscriptionStatus;
  email: string;
  name: string;
  planName: string;
  nextAt: Date | null;
  deliveries: number;
  paymentMode: "charge" | "invoice";
  items: string;
  openCancellation: boolean;
}

/**
 * Ungeprüfte Kündigungen: nicht sofort wirksam und noch nicht entschieden. Spalte ausdrücklich
 * mit Tabelle – im Select schreibt Drizzle sonst nur „id“, und das träfe die innere Tabelle.
 */
const openReview = sql`exists (select 1 from subscription_cancellations k
  where k.contract_id = subscription_contracts.id and not k.applied and k.decision is null)`;

export async function listSubscriptions(
  tx: Tx,
  filter: SubscriptionFilter = {},
  now = new Date(),
  limit = 200,
): Promise<SubscriptionRow[]> {
  const q = filter.q?.trim();
  const number = q && /^\d{1,9}$/.test(q) ? Number(q) : null;
  const like = q ? `%${q.toLowerCase().replace(/[%_\\]/g, "\\$&")}%` : null;
  const rows = await tx
    .select({
      contract: subscriptionContracts,
      items: sql<string>`(select string_agg(l.quantity || ' × ' || l.title, ', ' order by l.position)
        from subscription_lines l where l.contract_id = subscription_contracts.id)`,
      openCancellation: sql<boolean>`${openReview}`,
    })
    .from(subscriptionContracts)
    .where(
      and(
        filter.status ? eq(subscriptionContracts.status, filter.status) : undefined,
        filter.planId ? eq(subscriptionContracts.sellingPlanId, filter.planId) : undefined,
        filter.dueWithinDays !== undefined
          ? and(
              inArray(subscriptionContracts.status, ["active", "cancelled", "paused"]),
              lte(
                subscriptionContracts.nextAt,
                new Date(now.getTime() + (filter.dueWithinDays + 1) * 24 * 60 * 60 * 1000),
              ),
            )
          : undefined,
        filter.review ? openReview : undefined,
        like
          ? or(
              number !== null ? eq(subscriptionContracts.number, number) : undefined,
              sql`lower(${subscriptionContracts.email}) like ${like}`,
              sql`lower(${subscriptionContracts.billingAddress}->>'name') like ${like}`,
              sql`exists (select 1 from subscription_lines l
                where l.contract_id = subscription_contracts.id and lower(l.title) like ${like})`,
            )
          : undefined,
      ),
    )
    .orderBy(
      filter.dueWithinDays !== undefined
        ? asc(subscriptionContracts.nextAt)
        : desc(subscriptionContracts.number),
    )
    .limit(limit);
  return rows.map(({ contract, items, openCancellation }) => ({
    id: contract.id,
    number: contract.number,
    customerId: contract.customerId,
    status: contract.status,
    email: contract.email,
    name: contract.billingAddress.name,
    planName: contract.terms.name,
    nextAt: contract.nextAt,
    deliveries: contract.deliveries,
    paymentMode: contract.paymentMode,
    items: items ?? "",
    openCancellation,
  }));
}

/** Aktive Abos und Abo-Umsatz (bezahlte Abo-Bestellungen) der letzten 30 Tage */
export async function subscriptionStats(
  tx: Tx,
  now = new Date(),
): Promise<{ active: number; paused: number; revenue30: number; review: number }> {
  const [counts] = await tx
    .select({
      active: sql<number>`count(*) filter (where ${subscriptionContracts.status} in ('active', 'cancelled'))::int`,
      paused: sql<number>`count(*) filter (where ${subscriptionContracts.status} = 'paused')::int`,
      review: sql<number>`count(*) filter (where ${openReview})::int`,
    })
    .from(subscriptionContracts);
  const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const [revenue] = await tx
    .select({ sum: sql<number>`coalesce(sum(${orders.total}), 0)::int` })
    .from(orders)
    .where(
      and(
        inArray(orders.status, ["paid", "shipped"]),
        eq(orders.test, false),
        gte(orders.paidAt, since),
        sql`exists (select 1 from subscription_cycles y where y.order_id = ${orders.id})`,
      ),
    );
  return {
    active: counts?.active ?? 0,
    paused: counts?.paused ?? 0,
    review: counts?.review ?? 0,
    revenue30: revenue?.sum ?? 0,
  };
}

/** Werden Abos genutzt? (Menü „Abos“ im Admin) */
export async function subscriptionsInUse(tx: Tx): Promise<boolean> {
  const [any] = await tx
    .select({ id: subscriptionContracts.id })
    .from(subscriptionContracts)
    .limit(1);
  if (any) return true;
  const [plan] = await tx.select({ id: sellingPlans.id }).from(sellingPlans).limit(1);
  return Boolean(plan);
}

/** Alles für die Detailseite eines Abos */
export async function getSubscriptionDetail(tx: Tx, id: string) {
  const [contract] = await tx
    .select()
    .from(subscriptionContracts)
    .where(eq(subscriptionContracts.id, id));
  if (!contract) return null;
  const lines = await tx
    .select()
    .from(subscriptionLines)
    .where(eq(subscriptionLines.contractId, id))
    .orderBy(asc(subscriptionLines.position));
  const cycles = await tx
    .select({
      cycle: subscriptionCycles,
      order: {
        id: orders.id,
        number: orders.number,
        status: orders.status,
        total: orders.total,
        paymentStatus: orders.paymentStatus,
        test: orders.test,
      },
    })
    .from(subscriptionCycles)
    .leftJoin(orders, eq(orders.id, subscriptionCycles.orderId))
    .where(eq(subscriptionCycles.contractId, id))
    .orderBy(desc(subscriptionCycles.cycle));
  const events = await tx
    .select({ event: subscriptionEvents, userName: user.name })
    .from(subscriptionEvents)
    .leftJoin(user, eq(user.id, subscriptionEvents.userId))
    .where(eq(subscriptionEvents.contractId, id))
    .orderBy(desc(subscriptionEvents.createdAt))
    .limit(100);
  const cancellations = await tx
    .select()
    .from(subscriptionCancellations)
    .where(eq(subscriptionCancellations.contractId, id))
    .orderBy(desc(subscriptionCancellations.receivedAt));
  return {
    contract,
    lines,
    cycles: cycles.map((c) => ({ ...c.cycle, order: c.order?.id ? c.order : null })),
    events: events.map((e) => ({ ...e.event, userName: e.userName })),
    cancellations,
    next:
      contract.nextAt && ["active", "cancelled", "paused"].includes(contract.status)
        ? await renewalQuote(tx, contract)
        : null,
    nextLocked: cycles.some((c) => c.cycle.status === "scheduled" && c.cycle.orderId),
  };
}

async function lockContract(tx: Tx, id: string): Promise<SubscriptionContract> {
  const [contract] = await tx
    .select()
    .from(subscriptionContracts)
    .where(eq(subscriptionContracts.id, id))
    .for("update");
  if (!contract) throw new PortalError("Abo nicht gefunden.");
  return contract;
}

async function merchantEvent(
  tx: Tx,
  tenantId: string,
  contractId: string,
  userId: string,
  type: string,
  details: Record<string, unknown> = {},
) {
  await recordSubscriptionEvent(tx, {
    tenantId,
    contractId,
    type,
    actor: "merchant",
    userId,
    details: { ...details, via: "Admin" },
  });
}

/** Offene, noch nicht bestellte Lieferung verwerfen (Termin ändert sich) */
async function dropOpenCycle(tx: Tx, contractId: string): Promise<number> {
  const [open] = await tx
    .select()
    .from(subscriptionCycles)
    .where(
      and(
        eq(subscriptionCycles.contractId, contractId),
        eq(subscriptionCycles.status, "scheduled"),
      ),
    );
  if (open?.orderId) {
    throw new PortalError(
      "Die nächste Lieferung ist schon bestellt. Bitte erst die Bestellung erledigen oder stornieren.",
    );
  }
  if (open) {
    await tx
      .delete(subscriptionCycles)
      .where(
        and(
          eq(subscriptionCycles.contractId, contractId),
          eq(subscriptionCycles.cycle, open.cycle),
        ),
      );
  }
  const [last] = await tx
    .select({ n: sql<number | null>`max(${subscriptionCycles.cycle})` })
    .from(subscriptionCycles)
    .where(eq(subscriptionCycles.contractId, contractId));
  return (last?.n ?? 0) + 1;
}

const dateText = (date: Date) =>
  date.toLocaleDateString("de-DE", { dateStyle: "long", timeZone: "Europe/Berlin" });

/** Pause auf Widerruf (ohne Datum) – der Händler setzt das Abo später fort */
export async function pauseIndefinitely(
  tx: Tx,
  tenantId: string,
  id: string,
  userId: string,
  now = new Date(),
): Promise<void> {
  const contract = await lockContract(tx, id);
  if (contract.status !== "active")
    throw new PortalError("Nur ein laufendes Abo lässt sich pausieren.");
  await dropOpenCycle(tx, id);
  await tx
    .update(subscriptionContracts)
    .set({ status: "paused", pausedUntil: null, updatedAt: now })
    .where(eq(subscriptionContracts.id, id));
  await merchantEvent(tx, tenantId, id, userId, "paused", { until: null });
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_changed",
    contractId: id,
    change:
      "Dein Abo ist bis auf Weiteres pausiert. Es wird nichts geliefert und nichts abgebucht, bis wir es wieder fortsetzen.",
    notifyMerchant: false,
    by: "merchant",
  });
}

/**
 * Pausiertes Abo fortsetzen: nächste Lieferung am gewählten Tag (frühestens jetzt), der Takt läuft
 * von dort weiter. Auch nach endgültig gescheiterter Zahlung (pausiert).
 */
export async function resumeSubscription(
  tx: Tx,
  tenantId: string,
  id: string,
  userId: string,
  next: Date,
  now = new Date(),
): Promise<void> {
  const contract = await lockContract(tx, id);
  if (contract.status !== "paused") throw new PortalError("Das Abo ist nicht pausiert.");
  const at = next.getTime() < now.getTime() ? now : next;
  const cycle = await dropOpenCycle(tx, id);
  await tx
    .update(subscriptionContracts)
    .set({
      status: "active",
      pausedUntil: null,
      nextAt: at,
      scheduleAnchor: at,
      anchorCycle: cycle,
      updatedAt: now,
    })
    .where(eq(subscriptionContracts.id, id));
  await merchantEvent(tx, tenantId, id, userId, "resumed", { next: at.toISOString() });
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_changed",
    contractId: id,
    change: `Dein Abo läuft wieder. Die nächste Lieferung kommt am ${dateText(at)}.`,
    notifyMerchant: false,
    by: "merchant",
  });
}

/**
 * Kündigung durch den Shop: zum nächsten Termin (eine schon bestellte Lieferung kommt noch) oder
 * sofort (keine weitere Lieferung; eine schon bestellte Bestellung storniert der Händler selbst).
 */
export async function cancelByMerchant(
  tx: Tx,
  tenantId: string,
  id: string,
  userId: string,
  mode: "next" | "now",
  reason: string,
  now = new Date(),
): Promise<void> {
  const contract = await lockContract(tx, id);
  if (!["active", "paused", "cancelled"].includes(contract.status)) {
    throw new PortalError("Dieses Abo läuft nicht mehr.");
  }
  const [open] = await tx
    .select()
    .from(subscriptionCycles)
    .where(and(eq(subscriptionCycles.contractId, id), eq(subscriptionCycles.status, "scheduled")));
  if (open && !open.orderId) {
    await tx
      .delete(subscriptionCycles)
      .where(and(eq(subscriptionCycles.contractId, id), eq(subscriptionCycles.cycle, open.cycle)));
  }
  const pending = Boolean(open?.orderId) && mode === "next";
  await tx
    .update(subscriptionContracts)
    .set(
      pending
        ? {
            status: "cancelled",
            cancelledAt: now,
            endsAfterDelivery: contract.deliveries + 1,
            cancelReason: reason || null,
            updatedAt: now,
          }
        : {
            status: "ended",
            cancelledAt: now,
            endsAfterDelivery: contract.deliveries,
            cancelReason: reason || null,
            nextAt: null,
            // Mitgliedschaft (S8): zum nächsten Termin heißt Zugang bis dahin, sofort heißt sofort
            accessUntil:
              contract.terms.membership && mode === "next" && contract.status !== "paused"
                ? contract.nextAt
                : null,
            updatedAt: now,
          },
    )
    .where(eq(subscriptionContracts.id, id));
  await merchantEvent(tx, tenantId, id, userId, "cancelled", { mode, reason });
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_ended",
    contractId: id,
    reason: pending
      ? "vom Shop gekündigt – die schon bestellte Lieferung kommt noch"
      : "vom Shop gekündigt",
  });
}

/**
 * Kündigung aus dem Kündigungsbutton, die nicht sofort griff (außerordentlich, mit Datum oder
 * ohne passendes Abo), entscheiden. Übernehmen: ordentlich zum nächstmöglichen Termin bzw.
 * außerordentlich sofort. Ablehnen: Abo läuft weiter. Der Kunde bekommt eine Mail.
 */
export async function decideCancellation(
  tx: Tx,
  tenantId: string,
  cancellationId: string,
  userId: string,
  decision: "accepted" | "rejected",
  note: string,
  now = new Date(),
): Promise<void> {
  const [cancellation] = await tx
    .select()
    .from(subscriptionCancellations)
    .where(eq(subscriptionCancellations.id, cancellationId))
    .for("update");
  if (!cancellation) throw new PortalError("Kündigung nicht gefunden.");
  if (cancellation.applied || cancellation.decision) {
    throw new PortalError("Diese Kündigung ist schon erledigt.");
  }
  if (decision === "accepted" && !cancellation.contractId) {
    throw new PortalError("Diese Kündigung passt zu keinem Abo – bitte das Abo selbst kündigen.");
  }
  if (decision === "rejected" && note.trim() === "") {
    throw new PortalError("Bitte einen Grund für die Ablehnung angeben – er steht in der Mail.");
  }
  await tx
    .update(subscriptionCancellations)
    .set({ decision, decidedAt: now, decisionNote: note.trim() || null })
    .where(eq(subscriptionCancellations.id, cancellationId));
  if (decision === "accepted") {
    const contract = await lockContract(tx, cancellation.contractId!);
    if (["active", "paused", "cancelled"].includes(contract.status)) {
      const immediate = cancellation.kind === "extraordinary";
      const endsAfter = immediate
        ? contract.deliveries
        : cancellationEffectiveAfter(contract.terms, contract.deliveries, contract.prepaidThrough);
      const done = endsAfter <= contract.deliveries;
      if (done) await dropOpenCycle(tx, contract.id).catch(() => 0);
      await tx
        .update(subscriptionContracts)
        .set({
          status: "cancelled",
          cancelledAt: now,
          endsAfterDelivery: endsAfter,
          prepaidRenew: false,
          cancelReason: cancellation.reason || null,
          nextAt: done ? null : contract.nextAt,
          // Mitgliedschaft (S8): ordentlich gekündigt bleibt der Zugang bis zum nächsten Termin
          accessUntil:
            done && !immediate && contract.terms.membership && contract.status !== "paused"
              ? contract.nextAt
              : null,
          updatedAt: now,
        })
        .where(eq(subscriptionContracts.id, contract.id));
      await merchantEvent(tx, tenantId, contract.id, userId, "cancelled", {
        cancellationId,
        endsAfterDelivery: endsAfter,
      });
    }
  } else if (cancellation.contractId) {
    await merchantEvent(tx, tenantId, cancellation.contractId, userId, "cancellation_rejected", {
      cancellationId,
      note,
    });
  }
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_cancellation_decided",
    cancellationId,
  });
}

/**
 * Verlängerung jetzt auslösen: Termin auf jetzt, Takt läuft von hier weiter; der Planer legt die
 * Bestellung sofort an (Abbuchung als Job bzw. Rechnung).
 */
export async function renewNow(
  tx: Tx,
  tenantId: string,
  id: string,
  userId: string,
  now = new Date(),
): Promise<PlannerResult> {
  const contract = await lockContract(tx, id);
  if (!["active", "cancelled"].includes(contract.status) || !contract.nextAt) {
    throw new PortalError("Dieses Abo hat keine weitere Lieferung.");
  }
  const cycle = await dropOpenCycle(tx, id);
  await tx
    .update(subscriptionContracts)
    .set({ nextAt: now, scheduleAnchor: now, anchorCycle: cycle, updatedAt: now })
    .where(eq(subscriptionContracts.id, id));
  await merchantEvent(tx, tenantId, id, userId, "renewed_now", { cycle });
  return planRenewals(tx, tenantId, now);
}

/** Bestätigung zum Abschluss erneut senden (Bestellbestätigung der ersten Lieferung) */
export async function resendSubscriptionConfirmation(
  tx: Tx,
  tenantId: string,
  id: string,
  userId: string,
): Promise<void> {
  const [first] = await tx
    .select({ orderId: subscriptionCycles.orderId })
    .from(subscriptionCycles)
    .where(and(eq(subscriptionCycles.contractId, id), eq(subscriptionCycles.cycle, 1)));
  if (!first?.orderId) throw new PortalError("Zur ersten Lieferung gibt es keine Bestellung.");
  await enqueueOrderMails(tx, tenantId, first.orderId, ["order_confirmation"]);
  await merchantEvent(tx, tenantId, id, userId, "confirmation_resent");
}

/* ---- Schritt 2: Preis, Massenaktionen, Export ---- */

/** Preiserhöhung frühestens so viele Tage nach der Mail an den Kunden (Len, 30.10.) */
export const PRICE_NOTICE_DAYS = 28;

/**
 * Grundpreis einer Position ändern. Senken gilt sofort (noch nicht bestellte Lieferung wird neu
 * geplant). Erhöhen wird angekündigt: Mail an den Kunden mit altem und neuem Preis und dem Hinweis
 * aufs Kündigungsrecht; gilt ab der ersten Lieferung mindestens 4 Wochen danach.
 */
export async function setLinePrice(
  tx: Tx,
  tenantId: string,
  contractId: string,
  lineId: string,
  price: number,
  userId: string,
  now = new Date(),
): Promise<"lowered" | "announced" | "unchanged"> {
  if (!Number.isInteger(price) || price < 0 || price > 10_000_000) {
    throw new PortalError("Bitte einen gültigen Preis angeben.");
  }
  const contract = await lockContract(tx, contractId);
  if (!["active", "paused", "cancelled"].includes(contract.status)) {
    throw new PortalError("Dieses Abo läuft nicht mehr.");
  }
  const [row] = await tx
    .select({ line: subscriptionLines, current: variants.priceGross })
    .from(subscriptionLines)
    .leftJoin(variants, eq(variants.id, subscriptionLines.variantId))
    .where(and(eq(subscriptionLines.id, lineId), eq(subscriptionLines.contractId, contractId)));
  if (!row) throw new PortalError("Position nicht gefunden.");
  const { line } = row;
  const old = line.basePrice ?? row.current ?? 0;
  if (price === old && line.pendingPrice === null) return "unchanged";
  const label = `${line.title}${line.label ? ` (${line.label})` : ""}`;
  if (price <= old) {
    await tx
      .update(subscriptionLines)
      .set({ basePrice: price, pendingPrice: null, pendingFrom: null })
      .where(eq(subscriptionLines.id, lineId));
    // Noch nicht bestellte Lieferung neu planen – die Erinnerung nennt dann den neuen Betrag
    const [open] = await tx
      .select()
      .from(subscriptionCycles)
      .where(
        and(
          eq(subscriptionCycles.contractId, contractId),
          eq(subscriptionCycles.status, "scheduled"),
        ),
      );
    if (open && !open.orderId) {
      await tx
        .delete(subscriptionCycles)
        .where(
          and(
            eq(subscriptionCycles.contractId, contractId),
            eq(subscriptionCycles.cycle, open.cycle),
          ),
        );
    }
    await merchantEvent(tx, tenantId, contractId, userId, "price_changed", {
      lineId,
      from: old,
      to: price,
    });
    await enqueueSubscriptionMail(tx, tenantId, {
      template: "subscription_changed",
      contractId,
      change: `Der Grundpreis für ${label} sinkt von ${formatPrice(old)} auf ${formatPrice(price)} (vor deinem Abo-Rabatt).`,
      notifyMerchant: false,
      by: "merchant",
    });
    return "lowered";
  }
  const from = new Date(now.getTime() + PRICE_NOTICE_DAYS * 24 * 60 * 60 * 1000);
  await tx
    .update(subscriptionLines)
    .set({ pendingPrice: price, pendingFrom: from })
    .where(eq(subscriptionLines.id, lineId));
  await merchantEvent(tx, tenantId, contractId, userId, "price_increase_announced", {
    lineId,
    from: old,
    to: price,
    effective: from.toISOString(),
  });
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_price_notice",
    contractId,
    item: label,
    oldPrice: old,
    newPrice: price,
    from: from.toISOString(),
  });
  return "announced";
}

/** Preis-Sync: Grundpreise auf den heutigen Artikelpreis setzen (senken sofort, erhöhen angekündigt) */
export async function syncContractPrices(
  tx: Tx,
  tenantId: string,
  contractId: string,
  userId: string,
  now = new Date(),
): Promise<{ lowered: number; announced: number }> {
  const lines = await tx
    .select({ line: subscriptionLines, current: variants.priceGross })
    .from(subscriptionLines)
    .innerJoin(variants, eq(variants.id, subscriptionLines.variantId))
    .where(eq(subscriptionLines.contractId, contractId));
  const result = { lowered: 0, announced: 0 };
  for (const { line, current } of lines) {
    if ((line.pendingPrice ?? line.basePrice) === current) continue;
    const outcome = await setLinePrice(tx, tenantId, contractId, line.id, current, userId, now);
    if (outcome === "lowered") result.lowered++;
    if (outcome === "announced") result.announced++;
  }
  return result;
}

export const SUBSCRIPTION_BULK_JOB = "subscription_bulk";

export type BulkAction =
  | { action: "pause"; until: string }
  | { action: "shift"; days: number }
  | { action: "interval"; planId: string }
  | { action: "priceSync" };

export interface BulkPreview {
  id: string;
  number: number;
  name: string;
  /** Wird geändert (sonst übersprungen, mit Grund) */
  ok: boolean;
  note: string;
}

const day = (d: Date) =>
  d.toLocaleDateString("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" });

/** Vorschau einer Massenaktion: was mit jedem gewählten Abo passiert – ohne etwas zu ändern */
export async function previewBulk(
  tx: Tx,
  ids: string[],
  bulk: BulkAction,
  now = new Date(),
): Promise<BulkPreview[]> {
  if (ids.length === 0) return [];
  const contracts = await tx
    .select()
    .from(subscriptionContracts)
    .where(inArray(subscriptionContracts.id, ids))
    .orderBy(asc(subscriptionContracts.number));
  const locked = new Set(
    (
      await tx
        .select({ id: subscriptionCycles.contractId })
        .from(subscriptionCycles)
        .where(
          and(
            inArray(subscriptionCycles.contractId, ids),
            eq(subscriptionCycles.status, "scheduled"),
            sql`${subscriptionCycles.orderId} is not null`,
          ),
        )
    ).map((r) => r.id),
  );
  const result: BulkPreview[] = [];
  for (const c of contracts) {
    const base = { id: c.id, number: c.number, name: c.billingAddress.name };
    const running = ["active", "cancelled"].includes(c.status) && c.nextAt;
    if (bulk.action === "pause") {
      result.push(
        c.status !== "active"
          ? { ...base, ok: false, note: "läuft nicht" }
          : locked.has(c.id)
            ? { ...base, ok: false, note: "nächste Lieferung schon bestellt" }
            : { ...base, ok: true, note: `pausiert bis ${bulk.until}` },
      );
    } else if (bulk.action === "shift") {
      if (!running) result.push({ ...base, ok: false, note: "keine weitere Lieferung" });
      else if (locked.has(c.id))
        result.push({ ...base, ok: false, note: "nächste Lieferung schon bestellt" });
      else {
        const to = new Date(c.nextAt!.getTime() + bulk.days * 24 * 60 * 60 * 1000);
        result.push(
          to.getTime() < now.getTime() + 24 * 60 * 60 * 1000
            ? { ...base, ok: false, note: "neuer Termin läge vor morgen" }
            : { ...base, ok: true, note: `${day(c.nextAt!)} → ${day(to)}` },
        );
      }
    } else if (bulk.action === "interval") {
      if (!running) result.push({ ...base, ok: false, note: "keine weitere Lieferung" });
      else if (locked.has(c.id))
        result.push({ ...base, ok: false, note: "nächste Lieferung schon bestellt" });
      else if (c.sellingPlanId === bulk.planId)
        result.push({ ...base, ok: false, note: "hat diesen Plan schon" });
      else {
        const options = await portalOptions(tx, c);
        const plan = options.plans.find((p) => p.id === bulk.planId);
        result.push(
          plan
            ? {
                ...base,
                ok: true,
                note: `→ ${plan.name}${plan.total !== null ? `, ${formatPrice(plan.total)} je Lieferung` : ""}`,
              }
            : { ...base, ok: false, note: "Plan gilt nicht für alle Artikel" },
        );
      }
    } else {
      const lines = await tx
        .select({ line: subscriptionLines, current: variants.priceGross })
        .from(subscriptionLines)
        .innerJoin(variants, eq(variants.id, subscriptionLines.variantId))
        .where(eq(subscriptionLines.contractId, c.id));
      const changes = lines.filter((l) => (l.line.pendingPrice ?? l.line.basePrice) !== l.current);
      if (!["active", "paused", "cancelled"].includes(c.status))
        result.push({ ...base, ok: false, note: "läuft nicht" });
      else if (changes.length === 0) result.push({ ...base, ok: false, note: "Preise aktuell" });
      else
        result.push({
          ...base,
          ok: true,
          note: changes
            .map(
              (l) =>
                `${l.line.title}: ${formatPrice(l.line.basePrice ?? l.current)} → ${formatPrice(l.current)}${l.current > (l.line.basePrice ?? l.current) ? " (angekündigt, gilt in 4 Wochen)" : ""}`,
            )
            .join("; "),
        });
    }
  }
  return result;
}

/** Massenaktion als Hintergrund-Job einreihen (Worker der Admin-App) */
export async function enqueueBulk(
  tx: Tx,
  tenantId: string,
  ids: string[],
  bulk: BulkAction,
  userId: string,
): Promise<string> {
  const [job] = await tx
    .insert(jobs)
    .values({
      tenantId,
      type: SUBSCRIPTION_BULK_JOB,
      status: "queued",
      payload: { ids, bulk, userId },
      createdBy: userId,
    })
    .returning({ id: jobs.id });
  return job!.id;
}

/** Eine Massenaktion auf ein Abo anwenden (eine Transaktion je Abo) */
export async function applyBulk(
  tx: Tx,
  tenantId: string,
  id: string,
  bulk: BulkAction,
  userId: string,
  now = new Date(),
): Promise<void> {
  const [c] = await tx.select().from(subscriptionContracts).where(eq(subscriptionContracts.id, id));
  if (!c) throw new PortalError("Abo nicht gefunden.");
  const actor = { by: "merchant" as const, userId };
  if (bulk.action === "pause") {
    const until = atBerlinDay(bulk.until, c.nextAt ?? now);
    if (!until) throw new PortalError("Ungültiges Datum.");
    await pauseSubscription(tx, tenantId, c.email, c.number, until, now, actor);
  } else if (bulk.action === "shift") {
    if (!c.nextAt) throw new PortalError("Keine weitere Lieferung.");
    const to = new Date(c.nextAt.getTime() + bulk.days * 24 * 60 * 60 * 1000);
    await rescheduleNextDelivery(tx, tenantId, c.email, c.number, to, now, actor);
  } else if (bulk.action === "interval") {
    await changeInterval(tx, tenantId, c.email, c.number, bulk.planId, now, actor);
  } else {
    await syncContractPrices(tx, tenantId, c.id, userId, now);
  }
}

/** Zeilen für den CSV-Export der Abo-Liste (gleiche Filter wie die Liste) */
export async function exportSubscriptions(tx: Tx, filter: SubscriptionFilter, now = new Date()) {
  const rows = await listSubscriptions(tx, filter, now, 10_000);
  const ids = rows.map((r) => r.id);
  const contracts =
    ids.length > 0
      ? await tx.select().from(subscriptionContracts).where(inArray(subscriptionContracts.id, ids))
      : [];
  const byId = new Map(contracts.map((c) => [c.id, c]));
  return rows.map((r) => ({ row: r, contract: byId.get(r.id)! }));
}

/**
 * Abos eines Kunden (Kundenseite im Admin): über die Kundennummer, dazu Abos mit derselben
 * E-Mail-Adresse (z. B. Gast, bevor er als Kunde verknüpft war). Neueste zuerst.
 */
export async function subscriptionsForCustomer(
  tx: Tx,
  customer: { id: string; email: string | null },
): Promise<SubscriptionRow[]> {
  const rows = await tx
    .select({
      contract: subscriptionContracts,
      items: sql<string>`(select string_agg(l.quantity || ' × ' || l.title, ', ' order by l.position)
        from subscription_lines l where l.contract_id = subscription_contracts.id)`,
      openCancellation: sql<boolean>`${openReview}`,
    })
    .from(subscriptionContracts)
    .where(
      or(
        eq(subscriptionContracts.customerId, customer.id),
        customer.email
          ? sql`lower(${subscriptionContracts.email}) = ${customer.email.toLowerCase()}`
          : undefined,
      ),
    )
    .orderBy(desc(subscriptionContracts.number));
  return rows.map(({ contract, items, openCancellation }) => ({
    id: contract.id,
    number: contract.number,
    customerId: contract.customerId,
    status: contract.status,
    email: contract.email,
    name: contract.billingAddress.name,
    planName: contract.terms.name,
    nextAt: contract.nextAt,
    deliveries: contract.deliveries,
    paymentMode: contract.paymentMode,
    items: items ?? "",
    openCancellation,
  }));
}

/** Für die Kundenliste: je Kunde der „beste“ Abo-Status (läuft vor pausiert vor beendet) */
export async function subscriptionStatusByCustomer(
  tx: Tx,
  customerIds: string[],
): Promise<Map<string, SubscriptionStatus>> {
  if (customerIds.length === 0) return new Map();
  const rows = await tx
    .select({ customerId: subscriptionContracts.customerId, status: subscriptionContracts.status })
    .from(subscriptionContracts)
    .where(inArray(subscriptionContracts.customerId, customerIds));
  const rank: Record<SubscriptionStatus, number> = {
    active: 0,
    cancelled: 1,
    paused: 2,
    failed: 3,
    ended: 4,
  };
  const result = new Map<string, SubscriptionStatus>();
  for (const { customerId, status } of rows) {
    if (!customerId) continue;
    const current = result.get(customerId);
    if (!current || rank[status] < rank[current]) result.set(customerId, status);
  }
  return result;
}

/**
 * Nach dem Entsperren einer Firma (Sprint B): Solange sie gesperrt war, lief der Abo-Planer nicht.
 * Überfällige Abos liefern ab jetzt im gewohnten Takt weiter – ausgefallene Termine werden weder
 * nachgeliefert noch nachträglich abgebucht. Ein Abo, dessen Lieferung schon bestellt ist, bleibt
 * unverändert. Ergebnis: Zahl der neu angesetzten Abos.
 */
export async function resumeAfterBlock(
  tx: Tx,
  tenantId: string,
  now = new Date(),
): Promise<number> {
  const overdue = await tx
    .select({ id: subscriptionContracts.id })
    .from(subscriptionContracts)
    .where(and(eq(subscriptionContracts.status, "active"), lte(subscriptionContracts.nextAt, now)));
  let n = 0;
  for (const { id } of overdue) {
    await lockContract(tx, id);
    let cycle: number;
    try {
      cycle = await dropOpenCycle(tx, id);
    } catch (error) {
      if (error instanceof PortalError) continue;
      throw error;
    }
    await tx
      .update(subscriptionContracts)
      .set({ nextAt: now, scheduleAnchor: now, anchorCycle: cycle, updatedAt: now })
      .where(eq(subscriptionContracts.id, id));
    await recordSubscriptionEvent(tx, {
      tenantId,
      contractId: id,
      type: "resumed",
      actor: "system",
      userId: null,
      details: { next: now.toISOString(), reason: "Shop war gesperrt" },
    });
    n++;
  }
  return n;
}
