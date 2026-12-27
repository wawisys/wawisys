import { and, desc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import {
  AI_ADDON_AVAILABLE,
  AI_ADDON_PLANS,
  changeKind,
  netCents,
  PAYMENT_GRACE_DAYS,
  planOf,
  PLAN_LIMITS,
  type AiRuns,
  type Billing,
  type PlanId,
} from "../plans.js";
import { TARIFF_COUNTRIES, TARIFF_COUNTRY_NOTE } from "../billing-invoice-rules.js";
import {
  companyProfiles,
  jobs,
  memberships,
  shops,
  subscriptions,
  tenants,
  user,
  type SubscriptionStatus,
} from "../schema/index.js";
import { usage } from "./usage.js";

/*
 * Abos der Händler (Phase T). Alle Funktionen außer subscriptionTenant erwarten withTenant.
 * Den Status schreibt nur applyPaypalState – mit dem, was PayPal selbst geantwortet hat.
 */

export class BillingError extends Error {}

export type Subscription = typeof subscriptions.$inferSelect;

/** PayPal-Status → unser Status. APPROVAL_PENDING/APPROVED: noch nichts bezahlt. */
export function statusFromPaypal(paypal: string): SubscriptionStatus {
  switch (paypal) {
    case "ACTIVE":
      return "active";
    case "SUSPENDED":
      return "suspended";
    case "CANCELLED":
      return "cancelled";
    case "EXPIRED":
      return "expired";
    default:
      return "pending";
  }
}

/**
 * Gilt das Abo? Aktiv immer; ausgesetzt (Zahlung offen) während der Frist von 30 Tagen;
 * gekündigt bis zum Ende des bezahlten Zeitraums. Ist die letzte Zahlung zurückgebucht oder
 * erstattet, gilt es sofort nicht mehr – ohne Frist (Len, 26.10.). Ein Downgrade gilt erst ab
 * startsAt, ein durch Upgrade abgelöstes Abo nur bis endedAt (T2).
 */
export function subscriptionValid(
  row: Pick<Subscription, "status" | "paidUntil" | "paymentFailedAt" | "reversedAt"> &
    Partial<Pick<Subscription, "startsAt" | "endedAt">>,
  now = new Date(),
): boolean {
  if (row.reversedAt) return false;
  if (row.endedAt && row.endedAt <= now) return false;
  if (row.startsAt && row.startsAt > now) return false;
  if (row.status === "active") return true;
  if (row.status === "suspended") {
    const since = row.paymentFailedAt ?? now;
    return now.getTime() - since.getTime() < PAYMENT_GRACE_DAYS * 86_400_000;
  }
  if (row.status === "cancelled") return row.paidUntil !== null && row.paidUntil > now;
  return false;
}

export interface TenantBilling {
  /** Demo und nordfaden: kostenlos, ohne Abo */
  internal: boolean;
  /** Das Abo, das gerade gilt (höchstens eins) */
  current: Subscription | null;
  /** Bestätigter Wechsel, der erst später gilt (Downgrade zum Laufzeitende) */
  upcoming: Subscription | null;
  /** Abgeschlossene Abos, neueste zuerst (ohne abgebrochene Besuche bei PayPal) */
  history: Subscription[];
}

export async function tenantBilling(tx: Tx, now = new Date()): Promise<TenantBilling> {
  const [tenant] = await tx.select({ plan: tenants.plan }).from(tenants);
  const rows = await tx
    .select()
    .from(subscriptions)
    .where(inArray(subscriptions.status, ["active", "suspended", "cancelled", "expired"]))
    .orderBy(desc(subscriptions.createdAt));
  return {
    internal: tenant?.plan === "internal",
    current: rows.find((r) => subscriptionValid(r, now)) ?? null,
    upcoming:
      rows.find(
        (r) =>
          r.startsAt !== null &&
          r.startsAt > now &&
          (r.status === "active" || r.status === "suspended") &&
          !r.reversedAt,
      ) ?? null,
    history: rows,
  };
}

/** So lange blockiert ein offener Abschluss einen neuen (Doppelklick, zweiter Tab) */
const PENDING_LOCK_MS = 15 * 60_000;

/**
 * Passt die Firma in die Grenzen eines kleineren Tarifs? Sonst die Meldung, was zu viel ist –
 * ein Downgrade gibt es nur, wenn die neuen Grenzen eingehalten sind.
 */
export async function downgradeBlocker(tx: Tx, plan: PlanId): Promise<string | null> {
  const limits = PLAN_LIMITS[plan];
  const used = await usage(tx);
  const over: string[] = [];
  if (limits.products !== null && used.products > limits.products) {
    over.push(`${used.products} Artikel (erlaubt ${limits.products})`);
  }
  if (used.users > limits.users) {
    over.push(`${used.users} Nutzer inkl. offener Einladungen (erlaubt ${limits.users})`);
  }
  if (over.length === 0) return null;
  return `Für ${planOf(plan).name} hast du zu viel: ${over.join(", ")}. Bitte zuerst reduzieren.`;
}

/**
 * Abschluss vorbereiten: Die Zeile entsteht vor dem Aufruf bei PayPal – ihre ID ist der
 * Idempotenzschlüssel und Teil der Rückkehradresse. Gilt schon ein Abo, ist es ein Wechsel (T2):
 * Upgrade sofort (das alte wird nach der Bestätigung gekündigt und anteilig erstattet),
 * Downgrade und gleicher Tarif nach einer Kündigung ab dem Ende des bezahlten Zeitraums.
 */
export async function createPendingSubscription(
  tx: Tx,
  tenantId: string,
  input: { plan: PlanId; billing: Billing; aiRuns?: AiRuns; userId: string },
  now = new Date(),
): Promise<Subscription> {
  const aiRuns = input.aiRuns ?? 0;
  if (aiRuns > 0 && !AI_ADDON_AVAILABLE)
    throw new BillingError("„+ KI“ kommt bald – buchen geht, sobald der KI Automat läuft.");
  if (aiRuns > 0 && !AI_ADDON_PLANS.includes(input.plan))
    throw new BillingError("„+ KI“ gibt es ab dem Tarif Shop.");
  // Firmenzeile sperren: zwei gleichzeitige Klicks laufen nacheinander durch diese Prüfung
  await tx.execute(sql`select 1 from tenants where id = ${tenantId} for update`);
  const billing = await tenantBilling(tx, now);
  if (billing.internal) throw new BillingError("Diese Firma ist kostenlos und braucht kein Abo.");
  // Rechnungen gibt es vorerst nur mit 19 % deutscher USt (T3, Weg A – Len, 25.12.)
  const [profile] = await tx
    .select({
      street: companyProfiles.street,
      postalCode: companyProfiles.postalCode,
      city: companyProfiles.city,
      country: companyProfiles.country,
    })
    .from(companyProfiles)
    .limit(1);
  if (profile && !(TARIFF_COUNTRIES as readonly string[]).includes(profile.country)) {
    throw new BillingError(TARIFF_COUNTRY_NOTE);
  }
  if (!profile?.street?.trim() || !profile.postalCode?.trim() || !profile.city?.trim()) {
    throw new BillingError(
      "Für deine Rechnung brauchen wir die Anschrift deiner Firma – bitte zuerst unter Einstellungen → Firma ergänzen.",
    );
  }
  let replacesId: string | null = null;
  let startsAt: Date | null = null;
  const current = billing.current;
  if (current) {
    if (billing.upcoming) {
      throw new BillingError(
        "Ein Wechsel ist schon geplant. Ein weiterer ist möglich, sobald er gilt.",
      );
    }
    if (current.status === "suspended") {
      throw new BillingError(
        "Eine Zahlung ist offen. Bitte zuerst die Zahlungsquelle bei PayPal prüfen, dann wechseln.",
      );
    }
    const kind = changeKind(current, { ...input, aiRuns });
    if (kind === "same" && current.status === "active") {
      throw new BillingError("Diesen Tarif hast du schon.");
    }
    if (kind !== "upgrade") {
      const blocker = await downgradeBlocker(tx, input.plan);
      if (blocker) throw new BillingError(blocker);
      // Ein gekündigtes Abo hat keinen nächsten Termin mehr, aber den letzten bezahlten Tag
      if (!current.paidUntil || current.paidUntil <= now) {
        throw new BillingError("Das laufende Abo hat kein Ende – bitte Seite neu laden.");
      }
      startsAt = current.paidUntil;
    }
    replacesId = current.id;
  }
  // Zwei offene Abschlüsse, beide bei PayPal bestätigt, buchten doppelt ab
  const [open] = await tx
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.status, "pending"),
        isNull(subscriptions.cancelledAt),
        gt(subscriptions.createdAt, new Date(Date.now() - PENDING_LOCK_MS)),
      ),
    )
    .limit(1);
  if (open) {
    throw new BillingError(
      "Ein Abschluss ist schon offen – bitte im PayPal-Fenster bestätigen. In 15 Minuten kannst du neu starten.",
    );
  }
  const [row] = await tx
    .insert(subscriptions)
    .values({
      tenantId,
      plan: input.plan,
      billing: input.billing,
      aiRuns,
      netCents: netCents(input.plan, input.billing, aiRuns),
      createdBy: input.userId,
      replacesId,
      startsAt,
    })
    .returning();
  return row!;
}

export async function setSubscriptionPaypalId(tx: Tx, id: string, paypalId: string) {
  await tx.update(subscriptions).set({ paypalId }).where(eq(subscriptions.id, id));
}

/**
 * Abbruch im PayPal-Fenster: Die Zeile bleibt (PayPal könnte den Abschluss über einen alten Link
 * doch noch melden, dann findet der Abgleich sie), blockiert aber keinen neuen Versuch mehr.
 */
export async function abandonPendingSubscription(tx: Tx, id: string) {
  await tx
    .update(subscriptions)
    .set({ cancelledAt: new Date() })
    .where(and(eq(subscriptions.id, id), eq(subscriptions.status, "pending")));
}

/** PayPal hat den Abschluss nicht angenommen: die vorbereitete Zeile wieder entfernen */
export async function discardPendingSubscription(tx: Tx, id: string) {
  await tx
    .delete(subscriptions)
    .where(and(eq(subscriptions.id, id), eq(subscriptions.status, "pending")));
}

export async function findSubscription(tx: Tx, id: string): Promise<Subscription | null> {
  const [row] = await tx.select().from(subscriptions).where(eq(subscriptions.id, id));
  return row ?? null;
}

export async function findSubscriptionByPaypalId(
  tx: Tx,
  paypalId: string,
): Promise<Subscription | null> {
  const [row] = await tx.select().from(subscriptions).where(eq(subscriptions.paypalId, paypalId));
  return row ?? null;
}

/** Firma zu einer PayPal-Kennung – über Tenant-Grenzen, nur für den Webhook */
export async function subscriptionTenant(db: Executor, paypalId: string): Promise<string | null> {
  const rows = await db.execute<{ tenant: string | null }>(
    sql`select subscription_tenant(${paypalId}) as tenant`,
  );
  return rows[0]?.tenant ?? null;
}

/**
 * Stand von PayPal übernehmen. Nach einer Kündigung nennt PayPal keinen nächsten Termin mehr –
 * dann bleibt der letzte bekannte stehen und sagt, bis wann bezahlt ist.
 */
export async function applyPaypalState(
  tx: Tx,
  id: string,
  /** reversed: letzte Zahlung zurückgebucht/erstattet; null = nicht bekannt, Stand behalten */
  state: { status: string; nextBilling: Date | null; reversed?: boolean | null },
  now = new Date(),
): Promise<Subscription> {
  const row = await findSubscription(tx, id);
  if (!row) throw new BillingError("Abo nicht gefunden.");
  const status = statusFromPaypal(state.status);
  const [updated] = await tx
    .update(subscriptions)
    .set({
      status,
      paidUntil: state.nextBilling ?? row.paidUntil,
      paymentFailedAt:
        status === "suspended"
          ? (row.paymentFailedAt ?? now)
          : status === "active"
            ? null
            : row.paymentFailedAt,
      // Wieder bezahlt: beim nächsten Ausfall fangen die Hinweise von vorn an
      noticesSent: status === "active" ? 0 : row.noticesSent,
      // Ein abgebrochener Abschluss (cancelledAt bei „pending“) kann bei PayPal doch noch
      // bestätigt werden – dann gilt er als normales Abo
      cancelledAt:
        status === "cancelled"
          ? (row.cancelledAt ?? now)
          : row.status === "pending"
            ? null
            : row.cancelledAt,
      reversedAt:
        state.reversed == null ? row.reversedAt : state.reversed ? (row.reversedAt ?? now) : null,
      syncedAt: now,
    })
    .where(eq(subscriptions.id, id))
    .returning();
  return updated!;
}

/**
 * Wechsel, die noch auszuführen sind: neues Abo bestätigt, altes noch nicht gekündigt bzw.
 * erstattet. Der Webhook und die Rückkehr führen sie aus, der stündliche Lauf holt Ausfälle nach.
 */
export async function pendingSwitches(tx: Tx): Promise<Subscription[]> {
  const rows = await tx
    .select()
    .from(subscriptions)
    .where(and(isNotNull(subscriptions.replacesId), eq(subscriptions.status, "active")));
  const out: Subscription[] = [];
  for (const row of rows) {
    const old = await findSubscription(tx, row.replacesId!);
    if (old && !old.switchedAt) out.push(row);
  }
  return out;
}

/**
 * Den Wechsel für das alte Abo übernehmen – nur einer gewinnt (Webhook und Rückkehr kommen oft
 * gleichzeitig). null, wenn schon ein anderer dran war.
 */
export async function claimSwitch(tx: Tx, oldId: string, now = new Date()) {
  const [row] = await tx
    .update(subscriptions)
    .set({ switchedAt: now })
    .where(and(eq(subscriptions.id, oldId), isNull(subscriptions.switchedAt)))
    .returning();
  return row ?? null;
}

/** Wechsel gescheitert (PayPal nicht erreichbar): beim nächsten Abgleich noch einmal */
export async function releaseSwitch(tx: Tx, oldId: string) {
  await tx.update(subscriptions).set({ switchedAt: null }).where(eq(subscriptions.id, oldId));
}

/** Upgrade ausgeführt: das alte Abo gilt ab jetzt nicht mehr, erstattet wurde refundCents */
export async function endReplacedSubscription(
  tx: Tx,
  oldId: string,
  refund: number | null,
  now = new Date(),
) {
  await tx
    .update(subscriptions)
    .set({ endedAt: now, refundCents: refund })
    .where(eq(subscriptions.id, oldId));
}

export async function setNoticesSent(tx: Tx, id: string, count: number) {
  await tx.update(subscriptions).set({ noticesSent: count }).where(eq(subscriptions.id, id));
}

/** Firmen mit Abo oder geöffnetem Shop (außer „intern“) – für den stündlichen Lauf */
export async function billingTenants(db: Executor): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(sql`select billing_tenants() as id`);
  return rows.map((r) => r.id);
}

/** Mails rund um den Tarif an den Inhaber, verschickt vom Worker der Admin-App */
export const BILLING_MAIL_JOB = "billing_mail";

export type BillingMail =
  | { template: "order_limit"; limit: number }
  | { template: "payment_failed"; notice: 1 | 2 | 3; deadline: string }
  | { template: "shop_closed"; reason: "payment" | "ended" };

export async function enqueueBillingMail(tx: Tx, tenantId: string, mail: BillingMail) {
  await tx
    .insert(jobs)
    .values({ tenantId, type: BILLING_MAIL_JOB, status: "queued", payload: mail });
}

/**
 * Ohne gültiges Abo geht ein geöffneter Shop zurück in den Entwurf – nach 30 Tagen offener
 * Zahlung, nach einer Rückbuchung und zum Ende eines gekündigten Abos (ENTSCHEIDUNGEN.md,
 * Punkt 42). Die Daten bleiben; ein neues Abo und „Shop eröffnen“ machen ihn wieder auf.
 * true, wenn ein Shop geschlossen wurde (dann ist auch die Mail eingereiht).
 */
export async function closeShopForBilling(
  tx: Tx,
  tenantId: string,
  reason: "payment" | "ended",
): Promise<boolean> {
  const closed = await tx
    .update(shops)
    .set({ status: "draft", updatedAt: new Date() })
    .where(eq(shops.status, "live"))
    .returning({ id: shops.id });
  if (closed.length === 0) return false;
  await enqueueBillingMail(tx, tenantId, { template: "shop_closed", reason });
  return true;
}

/** Empfänger und Anrede der Tarif-Mails: der Inhaber der Firma */
export async function billingMailContext(tx: Tx) {
  const [tenant] = await tx.select({ name: tenants.name }).from(tenants);
  const [owner] = await tx
    .select({ email: user.email, name: user.name })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.role, "owner"))
    .limit(1);
  return { companyName: tenant?.name ?? "", owner: owner ?? null };
}
