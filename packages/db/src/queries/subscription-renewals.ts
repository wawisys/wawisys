import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, isNull, lte, max, or, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { variantLabel } from "../catalog-rules.js";
import { includedTax, taxBreakdown } from "../order-rules.js";
import {
  companyProfiles,
  memberships,
  orderItems,
  orders,
  paymentAccounts,
  products,
  shops,
  user,
  subscriptionContracts,
  subscriptionCycles,
  subscriptionLines,
  subscriptionOneTimeItems,
  tenants,
  variants,
  jobs,
} from "../schema/index.js";
import { zoneForCountry } from "../shipping-rules.js";
import {
  deliveryDate,
  discountFor,
  firstFixedDelivery,
  fixedDeliveryDate,
  prepaidPrice,
  retentionPrice,
  couponPrice,
  renewalShipping,
  type PlanTerms,
} from "../subscription-rules.js";
import { boxLabel, type BoxItem } from "../box-rules.js";
import { bookBox, packBox } from "./boxes.js";
import { listShippingZones } from "./cart.js";
import {
  cancelOrder,
  enqueueOrderMails,
  FIRST_ORDER_NUMBER,
  markOrderPaid,
  noteOrderLimit,
} from "./orders.js";
import { getSubscriptionSettings, type SubscriptionSettings } from "./selling-plans.js";
import { syncMembers } from "./membership.js";
import { bookStock, NegativeStockError, stockForVariants } from "./stock.js";
import type { SubscriptionContract } from "./subscription-contracts.js";
import { enqueueEvent } from "./webhooks.js";
import { recordSubscriptionEvent } from "./subscription-events.js";

/*
 * Verlängerungen von Kundenabos (Sprint S3, docs/ABOS.md). Der stündliche Planer im Worker der
 * Admin-App ruft `planRenewals` je Firma auf:
 *
 * 1. Rückt ein Termin in den Vorlauf der Erinnerung, entsteht der Zyklus (Abo, Lieferung) – über
 *    den Primärschlüssel genau einmal – und die Erinnerung geht raus (SEPA-Vorabankündigung).
 * 2. Ist er fällig, entsteht die Bestellung (Nummer, Lagerbuchung, `order.created`), und je nach
 *    Abo wird abgebucht (Job `subscription_charge`, Mollie-Mandat) oder per Vorkasse berechnet.
 * 3. „Bezahlt“ (Webhook oder Zahlungseingang von Hand) zählt die Lieferung und setzt den nächsten
 *    Termin (`completeRenewal`); eine abgelehnte Zahlung pausiert das Abo (`failRenewal`).
 *
 * Die Uhr ist überall ein Parameter, damit Tests sie vorstellen können. Alle Funktionen außer
 * `subscriptionDueTenants` erwarten withTenant.
 */

/** Abbuchung einer Verlängerung über Mollie – läuft im Worker außerhalb der Transaktion */
export const SUBSCRIPTION_CHARGE_JOB = "subscription_charge";
/** So viele Tage wartet eine Lieferung bei fehlendem Bestand höchstens (Einstellung „wait“) */
export const STOCK_WAIT_DAYS = 7;
/** Erinnerung nur, wenn sie mindestens so lange vor dem Termin ankommt */
const MIN_REMINDER_MS = 24 * 60 * 60 * 1000;
/** Probezeit: so viele Tage vor dem ersten bezahlten Termin kommt der Hinweis (PAngV, Fairness) */
export const TRIAL_NOTICE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Abo-Mails, verschickt vom Worker der Admin-App (apps/admin/src/lib/jobs/subscription-mail.ts) */
export type SubscriptionMail =
  | { template: "subscription_reminder"; contractId: string; cycle: number }
  | { template: "subscription_renewal"; orderId: string }
  | { template: "subscription_invoice"; orderId: string }
  /** final = letzter Versuch gescheitert; sonst steht der nächste Versuch am Zyklus */
  | { template: "subscription_payment_failed"; orderId: string; final: boolean }
  | { template: "subscription_invoice_reminder"; orderId: string }
  | { template: "subscription_skipped"; contractId: string; cycle: number; reason: string }
  | { template: "subscription_stock_wait"; contractId: string; cycle: number }
  | { template: "subscription_ended"; contractId: string; reason: string }
  /** Geschenk-Abo (S7): Mail an den Beschenkten, ohne Preise */
  | { template: "subscription_gift"; contractId: string }
  /** Prepaid (S7): noch eine bezahlte Lieferung – danach Ende bzw. Abbuchung je Lieferung */
  | { template: "subscription_prepaid_ending"; contractId: string }
  /** Von Hand angelegtes Abo (S5): Begrüßung, mit `token` Link „Zahlungsart hinterlegen“ */
  | { template: "subscription_welcome"; contractId: string; token?: string }
  /** Umgezogenes Abo (S9): Hinweis, mit `token` Link „Zahlungsart hinterlegen“ */
  | { template: "subscription_migrated"; contractId: string; token?: string }
  /** Preiserhöhung angekündigt (S5): alter und neuer Grundpreis, gilt ab `from` */
  | {
      template: "subscription_price_notice";
      contractId: string;
      item: string;
      oldPrice: number;
      newPrice: number;
      from: string;
    }
  /** Händler hat eine Kündigung übernommen oder abgelehnt (S5) – Mail an den Kunden */
  | { template: "subscription_cancellation_decided"; cancellationId: string }
  /** Kundenportal (S4): Bestätigung einer Änderung an den Kunden, auf Wunsch Hinweis an den Händler */
  | {
      template: "subscription_changed";
      contractId: string;
      change: string;
      notifyMerchant: boolean;
      /** Wer geändert hat – „Du hast …“ oder „Der Shop hat …“ */
      by?: "customer" | "merchant";
    };

export async function enqueueSubscriptionMail(
  tx: Tx,
  tenantId: string,
  mail: SubscriptionMail,
): Promise<void> {
  await tx.insert(jobs).values({ tenantId, type: "mail", status: "queued", payload: mail });
}

/** Firmen, bei denen der Planer bis `until` etwas zu tun hat (SECURITY DEFINER, Migration 0057) */
export async function subscriptionDueTenants(
  db: Executor,
  now: Date,
  until: Date,
): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(
    sql`select subscription_due_tenants(${now.toISOString()}::timestamptz, ${until.toISOString()}::timestamptz) as id`,
  );
  return rows.map((r) => r.id);
}

export interface RenewalLine {
  lineId: string;
  variantId: string;
  sku: string;
  title: string;
  label: string;
  quantity: number;
  /** Stückpreis dieser Lieferung (Grundpreis mit Abo-Rabatt bzw. Staffel) */
  unitPrice: number;
  taxRate: number;
  stock: number;
  /** Einmal-Artikel (Kundenportal): ohne Abo-Rabatt, nur mit dieser Lieferung */
  oneTimeId?: string;
  /** Angekündigter Preis gilt ab dieser Lieferung – mit der Bestellung wird er zum Grundpreis */
  pendingApplies?: boolean;
  /** Abo-Box (S7): Inhalt dieser Lieferung; sein Bestand wird gebucht */
  selection?: BoxItem[] | null;
  /** Box lässt sich nicht packen (Inhalt des Monats nicht geplant) */
  boxProblem?: string | null;
  /** Wird versendet; false bei Lieferart „ohne Versand“ (S8) */
  ships?: boolean;
}

export interface RenewalQuote {
  /** Lieferung, für die gerechnet wurde (1 = erste) */
  delivery: number;
  lines: RenewalLine[];
  /** Einmal-Artikel, die mit dieser Lieferung kommen (Bestand reicht) */
  extras: RenewalLine[];
  /** Einmal-Artikel ohne genug Bestand – sie warten auf die nächste Lieferung */
  extrasWaiting: string[];
  /** Positionen, deren Variante gelöscht ist – sie fallen weg */
  dropped: string[];
  goods: number;
  /** null = in das Land der Lieferadresse wird nicht mehr versendet */
  shipping: number | null;
  zoneName: string | null;
  total: number | null;
  /** Gilt ab dieser Lieferung ein anderer Rabatt als bei der vorigen (Probezeit, Staffel)? */
  priceChanged: boolean;
  /** Gratis-Geschenk des Plans zu dieser Lieferung (S6), 0 € – nur mit Bestand */
  gift: RenewalLine | null;
  /** Geschenk vorgesehen, aber nicht vorrätig oder nicht mehr erhältlich: sein Titel */
  giftMissing: string | null;
  /**
   * Prepaid (S7): „covered“ = schon bezahlt (0 €), „block“ = Abbuchung für den nächsten Block,
   * den der Kunde im Portal gekauft hat; null = Preis je Lieferung
   */
  prepaid: "covered" | "block" | null;
  /** Geht ein Paket raus? Nein, wenn nichts davon versendet wird (S8, z. B. Mitgliedschaft) */
  ships: boolean;
}

/**
 * Was die nächste Lieferung kostet: Grundpreis vom Abschluss (Punkt 46) bzw. – ohne festen
 * Grundpreis – der aktuelle Artikelpreis, Rabatt der Staffel, Versand neu berechnet.
 */
export async function renewalQuote(
  tx: Tx,
  contract: SubscriptionContract,
  delivery = contract.deliveries + 1,
): Promise<RenewalQuote> {
  const lines = await tx
    .select({
      line: subscriptionLines,
      price: variants.priceGross,
      taxRate: variants.taxRate,
      exists: variants.id,
    })
    .from(subscriptionLines)
    .leftJoin(variants, eq(variants.id, subscriptionLines.variantId))
    .where(eq(subscriptionLines.contractId, contract.id))
    .orderBy(asc(subscriptionLines.position));
  const present = lines.filter((l) => l.exists !== null);
  const stock = await stockForVariants(
    tx,
    present.map((l) => l.line.variantId!),
  );
  // Angekündigte Preiserhöhung (S5): gilt, wenn diese Lieferung am Stichtag oder danach liegt
  const due = contract.nextAt ?? new Date();
  const prepaid = prepaidState(contract, delivery);
  // Abo-Box (S7): Inhalt zum Termin – Auswahl des Kunden bzw. Monatsinhalt
  const boxes = new Map<string, Awaited<ReturnType<typeof packBox>>>();
  for (const { line } of present)
    boxes.set(line.id, await packBox(tx, line.variantId!, line.selection, due));
  const result: RenewalLine[] = present.map(({ line, price, taxRate }) => {
    const box = boxes.get(line.id)!;
    const pendingApplies =
      line.pendingPrice !== null && line.pendingFrom !== null && line.pendingFrom <= due;
    const base = pendingApplies ? line.pendingPrice! : (line.basePrice ?? price!);
    return {
      lineId: line.id,
      variantId: line.variantId!,
      sku: line.sku,
      title: line.title,
      label: box.items?.length ? boxLabel(box.items) : line.label,
      quantity: line.quantity,
      unitPrice:
        prepaid === "covered"
          ? 0
          : prepaidPrice(
              base,
              // Ohne gekauften Block je Lieferung, auch nach dem Prepaid („continue“)
              prepaid === "block" ? contract.terms : { ...contract.terms, prepaid: null },
              delivery,
              present.length,
              (price, n) =>
                couponPrice(
                  retentionPrice(price, contract.retentionDiscount, n),
                  contract.couponDiscount,
                  n,
                ),
            ),
      taxRate: taxRate!,
      stock: box.items ? (box.stock ?? 0) : (stock.get(line.variantId!) ?? 0),
      pendingApplies,
      selection: box.items,
      boxProblem: box.problem,
      ships: box.ships,
    };
  });
  // Bezahlte Prepaid-Lieferung: Einmal-Artikel warten auf die nächste mit Zahlung
  const oneTime = await tx
    .select({
      item: subscriptionOneTimeItems,
      variant: variants,
      title: products.title,
      options: products.options,
    })
    .from(subscriptionOneTimeItems)
    .innerJoin(variants, eq(variants.id, subscriptionOneTimeItems.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      and(
        eq(subscriptionOneTimeItems.contractId, contract.id),
        isNull(subscriptionOneTimeItems.orderId),
        prepaid === "covered" ? sql`false` : undefined,
      ),
    )
    .orderBy(asc(subscriptionOneTimeItems.createdAt));
  const extraStock = await stockForVariants(
    tx,
    oneTime.map((o) => o.variant.id),
  );
  const extras: RenewalLine[] = [];
  const extrasWaiting: string[] = [];
  for (const { item, variant, title, options } of oneTime) {
    const line: RenewalLine = {
      lineId: item.id,
      variantId: variant.id,
      sku: variant.sku,
      title,
      label: variantLabel(variant.optionValues, options),
      quantity: item.quantity,
      unitPrice: variant.priceGross,
      taxRate: variant.taxRate,
      stock: extraStock.get(variant.id) ?? 0,
      oneTimeId: item.id,
    };
    if (line.stock >= line.quantity) extras.push(line);
    else extrasWaiting.push(title);
  }
  const { gift, giftMissing } = await giftFor(tx, contract.terms, delivery);
  const goods = [...result, ...extras].reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  // Ohne Versand (S8): zählt nicht für den Versand; ohne Paket kein Versand und keine Zone nötig
  const parcel = [...result.filter((l) => l.ships !== false), ...extras];
  const ships = parcel.length > 0 || gift !== null;
  const parcelGoods = parcel.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const zone = zoneForCountry(await listShippingZones(tx), contract.shippingAddress.country);
  // Block: Versand je Lieferung, die Grenze für Gratisversand gilt für das einzelne Paket
  const count = prepaid === "block" ? contract.terms.prepaid!.deliveries : 1;
  const shipping = !ships
    ? 0
    : !zone
      ? null
      : prepaid === "covered"
        ? 0
        : count * renewalShipping(contract.terms.shipping, zone, Math.round(parcelGoods / count));
  return {
    delivery,
    lines: result,
    extras,
    extrasWaiting,
    dropped: lines.filter((l) => l.exists === null).map((l) => l.line.title),
    goods,
    shipping,
    zoneName: zone?.name ?? null,
    total: shipping === null ? null : goods + shipping,
    priceChanged:
      (delivery === 2 && Boolean(contract.terms.trial)) ||
      // Rabattcode läuft aus (P2 Schritt 2)
      (contract.couponDiscount?.toDelivery != null &&
        delivery === contract.couponDiscount.toDelivery + 1) ||
      (delivery > 1 &&
        JSON.stringify(discountFor(contract.terms, delivery)) !==
          JSON.stringify(discountFor(contract.terms, delivery - 1))),
    gift,
    giftMissing,
    prepaid,
    ships,
  };
}

/** Prepaid-Stand der Lieferung `delivery` (S7) */
export function prepaidState(
  contract: Pick<SubscriptionContract, "terms" | "prepaidThrough" | "prepaidRenew">,
  delivery: number,
): RenewalQuote["prepaid"] {
  if (!contract.terms.prepaid || contract.prepaidThrough === null) return null;
  if (delivery <= contract.prepaidThrough) return "covered";
  return contract.prepaidRenew ? "block" : null;
}

/**
 * Prepaid (S7): Nur noch eine bezahlte Lieferung offen – Hinweis an den Kunden, dass das Abo danach
 * endet bzw. je Lieferung abgebucht wird. Nicht, wenn er schon einen neuen Block gekauft hat.
 */
export async function notePrepaidEnding(
  tx: Tx,
  tenantId: string,
  contract: Pick<SubscriptionContract, "id" | "terms" | "prepaidRenew" | "status">,
): Promise<void> {
  if (!contract.terms.prepaid || contract.prepaidRenew || contract.status === "cancelled") return;
  await addEvent(tx, tenantId, contract.id, "prepaid_ending", {
    after: contract.terms.prepaid.after,
  });
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_prepaid_ending",
    contractId: contract.id,
  });
}

/** Geschenk des Plans zur Lieferung `delivery` – nur, solange es den Artikel mit Bestand gibt */
export async function giftFor(
  tx: Tx,
  terms: Pick<PlanTerms, "gift">,
  delivery: number,
): Promise<{ gift: RenewalLine | null; giftMissing: string | null }> {
  const planned = terms.gift;
  if (!planned || planned.delivery !== delivery) return { gift: null, giftMissing: null };
  const [row] = await tx
    .select({ variant: variants, title: products.title, options: products.options })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(and(eq(variants.id, planned.variantId), eq(products.active, true)));
  const stock = row ? ((await stockForVariants(tx, [row.variant.id])).get(row.variant.id) ?? 0) : 0;
  if (!row || stock < planned.quantity) return { gift: null, giftMissing: planned.title };
  return {
    gift: {
      lineId: `gift-${row.variant.id}`,
      variantId: row.variant.id,
      sku: row.variant.sku,
      title: row.title,
      label: variantLabel(row.variant.optionValues, row.options),
      quantity: planned.quantity,
      unitPrice: 0,
      taxRate: row.variant.taxRate,
      stock,
    },
    giftMissing: null,
  };
}

async function addEvent(
  tx: Tx,
  tenantId: string,
  contractId: string,
  type: string,
  details: Record<string, unknown>,
): Promise<void> {
  await recordSubscriptionEvent(tx, { tenantId, contractId, type, actor: "system", details });
}

/** Läuft das Abo nach `deliveries` bezahlten Lieferungen aus (gekündigt oder befristet)? */
function finished(contract: SubscriptionContract, deliveries: number): boolean {
  if (contract.status === "cancelled" && contract.endsAfterDelivery !== null) {
    if (deliveries >= contract.endsAfterDelivery) return true;
  }
  // Prepaid ohne Fortsetzung und ohne neuen Block: Ende nach der letzten bezahlten Lieferung
  if (
    contract.terms.prepaid?.after === "end" &&
    contract.prepaidThrough !== null &&
    !contract.prepaidRenew &&
    deliveries >= contract.prepaidThrough
  )
    return true;
  return contract.terms.maxDeliveries !== null && deliveries >= contract.terms.maxDeliveries;
}

async function endContract(
  tx: Tx,
  tenantId: string,
  contract: SubscriptionContract,
  reason: string,
  now: Date,
  notify: boolean,
  /** Mitgliedschaft (S8): bezahlt bis – so lange bleibt der Zugang */
  paidUntil: Date | null = contract.nextAt,
): Promise<void> {
  await tx
    .update(subscriptionContracts)
    .set({
      status: "ended",
      nextAt: null,
      accessUntil: contract.terms.membership ? paidUntil : null,
      updatedAt: now,
    })
    .where(eq(subscriptionContracts.id, contract.id));
  await addEvent(tx, tenantId, contract.id, "ended", { reason });
  if (notify) {
    await enqueueSubscriptionMail(tx, tenantId, {
      template: "subscription_ended",
      contractId: contract.id,
      reason,
    });
  }
}

/**
 * Termin der Lieferung `cycle` – im Takt ab dem Abschluss bzw. ab dem Anker, den Pause oder
 * verschobener Termin gesetzt haben (S4). Fest am Takt, egal wie spät gezahlt wurde.
 */
export function cycleDate(
  contract: Pick<SubscriptionContract, "startedAt" | "terms" | "scheduleAnchor" | "anchorCycle">,
  cycle: number,
): Date {
  const { intervalUnit, intervalCount, fixed } = contract.terms;
  if (fixed) {
    // Feste Termine (S7): ab dem Anker die folgenden Termine; ohne Anker ab der ersten Lieferung
    const anchored =
      contract.scheduleAnchor && contract.anchorCycle !== null && cycle >= contract.anchorCycle;
    return anchored
      ? fixedDeliveryDate(contract.scheduleAnchor!, fixed, cycle - contract.anchorCycle! + 1)
      : fixedDeliveryDate(firstFixedDelivery(contract.startedAt, fixed), fixed, cycle);
  }
  if (contract.scheduleAnchor && contract.anchorCycle !== null && cycle >= contract.anchorCycle) {
    return deliveryDate(
      contract.scheduleAnchor,
      intervalUnit,
      intervalCount,
      cycle - contract.anchorCycle + 1,
    );
  }
  return deliveryDate(contract.startedAt, intervalUnit, intervalCount, cycle);
}

/** Termin der Lieferung nach Zyklus `cycle` */
function dateAfter(contract: SubscriptionContract, cycle: number): Date {
  return cycleDate(contract, cycle + 1);
}

/** Lieferung fällt aus (Bestand, Versand, Storno): Zyklus „übersprungen“, nächster Termin */
async function skipCycle(
  tx: Tx,
  tenantId: string,
  contract: SubscriptionContract,
  cycle: number,
  reason: string,
  now: Date,
): Promise<void> {
  await tx
    .update(subscriptionCycles)
    .set({ status: "skipped", lastError: reason, updatedAt: now })
    .where(
      and(eq(subscriptionCycles.contractId, contract.id), eq(subscriptionCycles.cycle, cycle)),
    );
  await tx
    .update(subscriptionContracts)
    .set({ nextAt: dateAfter(contract, cycle), updatedAt: now })
    .where(eq(subscriptionContracts.id, contract.id));
  await addEvent(tx, tenantId, contract.id, "skipped", { cycle, reason });
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_skipped",
    contractId: contract.id,
    cycle,
    reason,
  });
}

export interface PlannerResult {
  reminders: number;
  /** Bestellungen, die jetzt per Mollie abgebucht werden (Job `subscription_charge`) */
  charges: string[];
  /** Bestellungen im Rechnungsmodus (Vorkasse) */
  invoices: string[];
  /** Schon bezahlte Prepaid-Lieferungen (S7) */
  prepaid: string[];
  skipped: number;
  waiting: number;
  ended: number;
  resumed: number;
  /** Abgelehnte Abbuchungen, die jetzt erneut versucht werden */
  retries: string[];
  /** Zahlungserinnerungen im Rechnungsmodus */
  paymentReminders: number;
}

/**
 * Ein Lauf des Planers für die Firma im Kontext. Sperrt Abos und Zyklen mit SKIP LOCKED – ein
 * zweiter Worker überspringt, was der erste gerade bearbeitet, und der Primärschlüssel des Zyklus
 * sowie der eindeutige Index (Abo, Lieferung) an `orders` verhindern doppelte Bestellungen.
 */
export async function planRenewals(
  tx: Tx,
  tenantId: string,
  now = new Date(),
): Promise<PlannerResult> {
  const settings = await getSubscriptionSettings(tx);
  const result: PlannerResult = {
    reminders: 0,
    charges: [],
    invoices: [],
    prepaid: [],
    skipped: 0,
    waiting: 0,
    ended: 0,
    resumed: 0,
    retries: [],
    paymentReminders: 0,
  };

  // Pause abgelaufen: Abo läuft weiter, ein verpasster Termin wird gleich nachgeholt
  const resumed = await tx
    .update(subscriptionContracts)
    .set({ status: "active", pausedUntil: null, updatedAt: now })
    .where(
      and(eq(subscriptionContracts.status, "paused"), lte(subscriptionContracts.pausedUntil, now)),
    )
    .returning({ id: subscriptionContracts.id });
  for (const { id } of resumed) await addEvent(tx, tenantId, id, "resumed", {});
  result.resumed = resumed.length;

  // Gekündigt und keine Lieferung mehr offen (Kündigungsbutton): Abo ist vorbei
  const over = await tx
    .update(subscriptionContracts)
    .set({ status: "ended", updatedAt: now })
    .where(and(eq(subscriptionContracts.status, "cancelled"), isNull(subscriptionContracts.nextAt)))
    .returning({ id: subscriptionContracts.id });
  for (const { id } of over) await addEvent(tx, tenantId, id, "ended", { reason: "Gekündigt" });
  result.ended += over.length;

  // 1. Zyklen anlegen, sobald der Termin im Vorlauf der Erinnerung liegt
  const horizon = new Date(
    now.getTime() + Math.max(settings.reminderDays, TRIAL_NOTICE_DAYS) * DAY_MS,
  );
  const reminderHorizon = new Date(now.getTime() + settings.reminderDays * DAY_MS);
  const open = tx
    .select({ id: subscriptionCycles.contractId })
    .from(subscriptionCycles)
    .where(
      and(
        eq(subscriptionCycles.contractId, subscriptionContracts.id),
        eq(subscriptionCycles.status, "scheduled"),
      ),
    );
  const upcoming = await tx
    .select()
    .from(subscriptionContracts)
    .where(
      and(
        or(
          inArray(subscriptionContracts.status, ["active", "cancelled"]),
          // Befristete Pause (Kundenportal): Erinnerung kommt vor dem Ende der Pause
          and(
            eq(subscriptionContracts.status, "paused"),
            sql`${subscriptionContracts.pausedUntil} is not null`,
          ),
        ),
        lte(subscriptionContracts.nextAt, horizon),
        sql`not exists (${open})`,
      ),
    )
    .for("update", { skipLocked: true });
  for (const contract of upcoming) {
    // Erneut prüfen, jetzt mit Sperre und frischem Stand: Hatte ein zweiter Planer das Abo gerade
    // gesperrt und gibt es frei, wertet Postgres das „not exists“ oben noch mit dem alten Stand
    // aus – ohne diese Prüfung entstünde eine zweite Lieferung zum selben Termin.
    const [already] = await tx
      .select({ cycle: subscriptionCycles.cycle })
      .from(subscriptionCycles)
      .where(
        and(
          eq(subscriptionCycles.contractId, contract.id),
          eq(subscriptionCycles.status, "scheduled"),
        ),
      );
    if (already) continue;
    // Ende der Probezeit (S7): Hinweis mindestens TRIAL_NOTICE_DAYS vorher, sonst normaler Vorlauf
    const trialEnds = Boolean(contract.terms.trial) && contract.deliveries === 1;
    if (!trialEnds && contract.nextAt! > reminderHorizon) continue;
    if (finished(contract, contract.deliveries)) {
      await endContract(
        tx,
        tenantId,
        contract,
        contract.status === "cancelled" ? "Gekündigt" : "Alle Lieferungen erfolgt",
        now,
        true,
      );
      result.ended++;
      continue;
    }
    const [last] = await tx
      .select({ n: max(subscriptionCycles.cycle) })
      .from(subscriptionCycles)
      .where(eq(subscriptionCycles.contractId, contract.id));
    const cycle = (last?.n ?? 0) + 1;
    const inserted = await tx
      .insert(subscriptionCycles)
      .values({ tenantId, contractId: contract.id, cycle, dueAt: contract.nextAt! })
      .onConflictDoNothing()
      .returning({ cycle: subscriptionCycles.cycle });
    if (inserted.length === 0) continue;
    // Schon bezahlte Prepaid-Lieferung: nichts abzubuchen, also keine Vorabankündigung
    const covered = prepaidState(contract, contract.deliveries + 1) === "covered";
    if (
      (settings.reminderDays > 0 || trialEnds) &&
      !covered &&
      contract.nextAt!.getTime() - now.getTime() >= MIN_REMINDER_MS
    ) {
      await tx
        .update(subscriptionCycles)
        .set({ remindedAt: now })
        .where(
          and(eq(subscriptionCycles.contractId, contract.id), eq(subscriptionCycles.cycle, cycle)),
        );
      await enqueueSubscriptionMail(tx, tenantId, {
        template: "subscription_reminder",
        contractId: contract.id,
        cycle,
      });
      result.reminders++;
    }
  }

  // 2. Fällige Zyklen ohne Bestellung: bestellen und abbuchen bzw. berechnen
  const due = await tx
    .select({ cycle: subscriptionCycles, contract: subscriptionContracts })
    .from(subscriptionCycles)
    .innerJoin(subscriptionContracts, eq(subscriptionContracts.id, subscriptionCycles.contractId))
    .where(
      and(
        eq(subscriptionCycles.status, "scheduled"),
        isNull(subscriptionCycles.orderId),
        lte(subscriptionCycles.dueAt, now),
        inArray(subscriptionContracts.status, ["active", "cancelled"]),
      ),
    )
    .orderBy(asc(subscriptionCycles.dueAt))
    .for("update", { of: [subscriptionCycles, subscriptionContracts], skipLocked: true });
  for (const { cycle, contract } of due) {
    const outcome = await startRenewal(tx, tenantId, contract, cycle, settings, now);
    if (outcome.kind === "charge") result.charges.push(outcome.orderId);
    else if (outcome.kind === "invoice") result.invoices.push(outcome.orderId);
    else if (outcome.kind === "prepaid") result.prepaid.push(outcome.orderId);
    else if (outcome.kind === "skipped") result.skipped++;
    else if (outcome.kind === "waiting") result.waiting++;
    else if (outcome.kind === "ended") result.ended++;
  }

  // 3. Abgelehnte Abbuchungen: zum geplanten Zeitpunkt erneut abbuchen
  const retries = await tx
    .select({ cycle: subscriptionCycles, orderId: orders.id })
    .from(subscriptionCycles)
    .innerJoin(orders, eq(orders.id, subscriptionCycles.orderId))
    .where(
      and(
        eq(subscriptionCycles.status, "scheduled"),
        lte(subscriptionCycles.retryAt, now),
        eq(orders.status, "new"),
        isNull(orders.paymentRef),
      ),
    )
    .for("update", { of: [subscriptionCycles], skipLocked: true });
  for (const { cycle, orderId } of retries) {
    await tx
      .update(subscriptionCycles)
      .set({ retryAt: null, updatedAt: now })
      .where(
        and(
          eq(subscriptionCycles.contractId, cycle.contractId),
          eq(subscriptionCycles.cycle, cycle.cycle),
        ),
      );
    await requeueCharge(tx, tenantId, orderId);
    result.retries.push(orderId);
  }

  // 4. Rechnungsmodus: einmal an die offene Rechnung erinnern
  if (settings.invoiceReminderDays > 0) {
    const unpaid = await tx
      .select({ cycle: subscriptionCycles, orderId: orders.id })
      .from(subscriptionCycles)
      .innerJoin(orders, eq(orders.id, subscriptionCycles.orderId))
      .innerJoin(subscriptionContracts, eq(subscriptionContracts.id, subscriptionCycles.contractId))
      .where(
        and(
          eq(subscriptionCycles.status, "scheduled"),
          isNull(subscriptionCycles.paymentRemindedAt),
          eq(subscriptionContracts.paymentMode, "invoice"),
          eq(orders.status, "new"),
          lte(orders.createdAt, new Date(now.getTime() - settings.invoiceReminderDays * DAY_MS)),
        ),
      )
      .for("update", { of: [subscriptionCycles], skipLocked: true });
    for (const { cycle, orderId } of unpaid) {
      await tx
        .update(subscriptionCycles)
        .set({ paymentRemindedAt: now, updatedAt: now })
        .where(
          and(
            eq(subscriptionCycles.contractId, cycle.contractId),
            eq(subscriptionCycles.cycle, cycle.cycle),
          ),
        );
      await enqueueSubscriptionMail(tx, tenantId, {
        template: "subscription_invoice_reminder",
        orderId,
      });
      result.paymentReminders++;
    }
  }
  // Mitgliedschaft (S8): Merkmal „Mitglied“ am Kunden nachziehen (Webhook bei Änderung)
  await syncMembers(tx, tenantId, now);
  return result;
}

type Cycle = typeof subscriptionCycles.$inferSelect;
type RenewalOutcome =
  | { kind: "charge" | "invoice" | "prepaid"; orderId: string }
  | { kind: "skipped" | "waiting" | "ended" };

async function startRenewal(
  tx: Tx,
  tenantId: string,
  contract: SubscriptionContract,
  cycle: Cycle,
  settings: SubscriptionSettings,
  now: Date,
): Promise<RenewalOutcome> {
  const quote = await renewalQuote(tx, contract);
  if (quote.lines.length === 0) {
    await tx
      .update(subscriptionCycles)
      .set({ status: "skipped", lastError: "Artikel nicht mehr erhältlich", updatedAt: now })
      .where(
        and(
          eq(subscriptionCycles.contractId, contract.id),
          eq(subscriptionCycles.cycle, cycle.cycle),
        ),
      );
    await endContract(tx, tenantId, contract, "Die Artikel gibt es nicht mehr", now, true);
    return { kind: "ended" };
  }
  if (quote.total === null) {
    await skipCycle(
      tx,
      tenantId,
      contract,
      cycle.cycle,
      "In das Land der Lieferadresse wird nicht mehr versendet",
      now,
    );
    return { kind: "skipped" };
  }
  const short = quote.lines.filter((l) => l.stock < l.quantity);
  if (short.length > 0) {
    const reason =
      short.find((l) => l.boxProblem)?.boxProblem ??
      `Nicht genug Bestand: ${short.map((l) => l.title).join(", ")}`;
    if (settings.outOfStock === "wait" && cycle.attempts + 1 < STOCK_WAIT_DAYS) {
      const retry = new Date(now.getTime() + DAY_MS);
      await tx
        .update(subscriptionCycles)
        .set({ attempts: cycle.attempts + 1, dueAt: retry, lastError: reason, updatedAt: now })
        .where(
          and(
            eq(subscriptionCycles.contractId, contract.id),
            eq(subscriptionCycles.cycle, cycle.cycle),
          ),
        );
      await tx
        .update(subscriptionContracts)
        .set({ nextAt: retry, updatedAt: now })
        .where(eq(subscriptionContracts.id, contract.id));
      // Der Händler erfährt es einmal, beim ersten Warten
      if (cycle.attempts === 0) {
        await addEvent(tx, tenantId, contract.id, "waiting_for_stock", {
          cycle: cycle.cycle,
          reason,
        });
        await enqueueSubscriptionMail(tx, tenantId, {
          template: "subscription_stock_wait",
          contractId: contract.id,
          cycle: cycle.cycle,
        });
      }
      return { kind: "waiting" };
    }
    await skipCycle(tx, tenantId, contract, cycle.cycle, reason, now);
    return { kind: "skipped" };
  }

  // Bestellung in einem Sicherungspunkt: geht der Bestand doch aus (paralleler Kauf), überspringen
  let orderId: string;
  try {
    orderId = await tx.transaction((inner) =>
      createRenewalOrder(inner, tenantId, contract, cycle.cycle, quote, now),
    );
  } catch (error) {
    if (!(error instanceof NegativeStockError)) throw error;
    await skipCycle(tx, tenantId, contract, cycle.cycle, "Bestand inzwischen ausverkauft", now);
    return { kind: "skipped" };
  }
  await tx
    .update(subscriptionCycles)
    .set({ orderId, updatedAt: now })
    .where(
      and(
        eq(subscriptionCycles.contractId, contract.id),
        eq(subscriptionCycles.cycle, cycle.cycle),
      ),
    );
  if (quote.dropped.length > 0) {
    await addEvent(tx, tenantId, contract.id, "lines_dropped", {
      cycle: cycle.cycle,
      titles: quote.dropped,
    });
  }
  if (quote.prepaid === "covered") {
    // Prepaid (S7): schon bezahlt – Lieferauftrag gleich „bezahlt“, der Händler versendet
    await markOrderPaid(tx, tenantId, orderId);
    await enqueueOrderMails(tx, tenantId, orderId, ["order_notification"]);
    return { kind: "prepaid", orderId };
  }
  if (contract.paymentMode === "charge") {
    await tx.insert(jobs).values({
      tenantId,
      type: SUBSCRIPTION_CHARGE_JOB,
      status: "queued",
      payload: { orderId },
    });
    return { kind: "charge", orderId };
  }
  // Rechnungsmodus: Bankverbindung an den Kunden, Hinweis an den Händler
  await enqueueSubscriptionMail(tx, tenantId, { template: "subscription_invoice", orderId });
  await enqueueOrderMails(tx, tenantId, orderId, ["order_notification"]);
  return { kind: "invoice", orderId };
}

/**
 * Bestellung zur Verlängerung – wie `placeOrder`, nur aus den Abo-Positionen statt aus dem Korb:
 * Nummer, Positionen mit Steuer, Bestand als Verkauf, `order.created`. Zahlung offen („neu“).
 */
async function createRenewalOrder(
  tx: Tx,
  tenantId: string,
  contract: SubscriptionContract,
  cycle: number,
  quote: RenewalQuote,
  now: Date,
): Promise<string> {
  const [tenant] = await tx
    .select({ taxMode: tenants.taxMode })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const smallBusiness = tenant?.taxMode === "small_business";
  // Testabo (Shop im Entwurf beim Abschluss) bleibt ein Test – auch bei der Abbuchung
  const [first] = await tx
    .select({ test: orders.test })
    .from(subscriptionCycles)
    .innerJoin(orders, eq(orders.id, subscriptionCycles.orderId))
    .where(
      and(
        eq(subscriptionCycles.contractId, contract.id),
        eq(subscriptionCycles.cycle, 1),
        // Die eigene erste Lieferung (von Hand angelegtes Abo) zählt nicht
        sql`${orders.subscriptionContractId} is null`,
      ),
    );
  // Ohne Bestellung aus der Kasse (von Hand angelegt): Test, solange der Shop im Entwurf ist
  const [shop] = first
    ? []
    : await tx.select({ status: shops.status }).from(shops).where(eq(shops.id, contract.shopId));
  const test = first ? first.test : shop?.status !== "live";

  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`order_number:${tenantId}`}))`);
  const [last] = await tx.select({ n: sql<number | null>`max(${orders.number})` }).from(orders);
  const number = Math.max((last?.n ?? 0) + 1, FIRST_ORDER_NUMBER);

  const rate = (r: number) => (smallBusiness ? 0 : r);
  const lines = [...quote.lines, ...quote.extras].map((l) => {
    const lineTotal = l.unitPrice * l.quantity;
    return {
      line: l,
      lineTotal,
      taxRate: rate(l.taxRate),
      taxAmount: includedTax(lineTotal, rate(l.taxRate)),
    };
  });
  const [order] = await tx
    .insert(orders)
    .values({
      tenantId,
      shopId: contract.shopId,
      number,
      test,
      customerId: contract.customerId,
      email: contract.email,
      billingAddress: contract.billingAddress,
      shippingAddress: contract.shippingAddress,
      shippingZone: quote.zoneName,
      subtotal: quote.goods,
      shippingCost: quote.shipping!,
      total: quote.total!,
      taxes: smallBusiness ? {} : taxBreakdown(lines, quote.shipping!),
      smallBusiness,
      paymentProvider:
        quote.prepaid === "covered"
          ? "prepaid"
          : contract.paymentMode === "charge"
            ? "mollie"
            : "prepayment",
      note: "",
      giftInfo: contract.giftInfo,
      ships: quote.ships,
      statusToken: randomBytes(24).toString("base64url"),
      subscriptionContractId: contract.id,
      subscriptionCycle: cycle,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: orders.id });
  await tx.insert(orderItems).values(
    lines.map(({ line, lineTotal, taxRate, taxAmount }) => ({
      tenantId,
      orderId: order!.id,
      variantId: line.variantId,
      sku: line.sku,
      title: line.title,
      label: line.oneTimeId ? line.label : prepaidLabel(line.label, contract, quote),
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      // Einmal-Artikel gehören nicht zum Abo
      sellingPlanId: line.oneTimeId ? null : contract.sellingPlanId,
      subscriptionTerms: line.oneTimeId ? null : contract.terms,
      selection: line.selection ?? null,
      taxRate,
      taxAmount,
      lineTotal,
    })),
  );
  for (const { line } of lines) {
    if (line.selection) {
      await bookBox(
        tx,
        tenantId,
        line.selection,
        line.quantity,
        "sale",
        order!.id,
        `Bestellung ${number} (Abo ${contract.number})`,
      );
      continue;
    }
    await bookStock(tx, tenantId, {
      variantId: line.variantId,
      quantity: -line.quantity,
      reason: "sale",
      orderId: order!.id,
      note: `Bestellung ${number} (Abo ${contract.number})`,
    });
  }
  await addGift(tx, tenantId, contract.id, order!.id, cycle, quote, {
    note: `Bestellung ${number} (Abo ${contract.number})`,
    sellingPlanId: contract.sellingPlanId,
    taxRate: rate,
  });
  // Angekündigter Preis ist mit dieser Lieferung erreicht: wird zum Grundpreis
  for (const line of quote.lines.filter((l) => l.pendingApplies)) {
    await tx
      .update(subscriptionLines)
      .set({
        basePrice: sql`${subscriptionLines.pendingPrice}`,
        pendingPrice: null,
        pendingFrom: null,
      })
      .where(eq(subscriptionLines.id, line.lineId));
  }
  if (quote.extras.length > 0) {
    await tx
      .update(subscriptionOneTimeItems)
      .set({ orderId: order!.id })
      .where(
        inArray(
          subscriptionOneTimeItems.id,
          quote.extras.map((e) => e.oneTimeId!),
        ),
      );
  }
  await enqueueEvent(tx, tenantId, "order.created", {
    order_id: order!.id,
    number,
    total: quote.total,
    test,
    subscription_contract_id: contract.id,
    subscription_cycle: cycle,
  });
  if (!test) await noteOrderLimit(tx, tenantId);
  return order!.id;
}

/** „Größe M · Lieferung 3 von 6, bezahlt“ bzw. „… · 6 Lieferungen im Voraus“ (S7) */
function prepaidLabel(label: string, contract: SubscriptionContract, quote: RenewalQuote): string {
  const prepaid = contract.terms.prepaid;
  if (!prepaid || !quote.prepaid) return label;
  const note =
    quote.prepaid === "block"
      ? `${prepaid.deliveries} Lieferungen im Voraus`
      : `Lieferung ${quote.delivery - (contract.prepaidThrough! - prepaid.deliveries)} von ${prepaid.deliveries}, bezahlt`;
  return label ? `${label} · ${note}` : note;
}

/**
 * Geschenk zur Bestellung legen (S6): Bestand in einem Sicherungspunkt buchen – reicht er doch
 * nicht, fehlt nur das Geschenk, die Lieferung geht trotzdem. Beides steht im Verlauf.
 */
export async function addGift(
  tx: Tx,
  tenantId: string,
  contractId: string | null,
  orderId: string,
  cycle: number,
  { gift, giftMissing }: Pick<RenewalQuote, "gift" | "giftMissing">,
  options: { note: string; sellingPlanId: string | null; taxRate: (rate: number) => number },
): Promise<boolean> {
  let missing = giftMissing;
  if (gift) {
    try {
      await tx.transaction((inner) =>
        bookStock(inner, tenantId, {
          variantId: gift.variantId,
          quantity: -gift.quantity,
          reason: "sale",
          orderId,
          note: `${options.note}, Geschenk`,
        }),
      );
      await tx.insert(orderItems).values({
        tenantId,
        orderId,
        variantId: gift.variantId,
        sku: gift.sku,
        title: gift.title,
        label: gift.label ? `${gift.label} · Geschenk` : "Geschenk",
        quantity: gift.quantity,
        unitPrice: 0,
        sellingPlanId: options.sellingPlanId,
        subscriptionTerms: null,
        gift: true,
        taxRate: options.taxRate(gift.taxRate),
        taxAmount: 0,
        lineTotal: 0,
      });
      if (contractId) {
        await addEvent(tx, tenantId, contractId, "gift_added", { cycle, title: gift.title });
      }
      return true;
    } catch (error) {
      if (!(error instanceof NegativeStockError)) throw error;
      missing = gift.title;
    }
  }
  if (missing && contractId) {
    await addEvent(tx, tenantId, contractId, "gift_missing", { cycle, title: missing });
  }
  return false;
}

type Order = typeof orders.$inferSelect;

/**
 * Hat der Planer die Bestellung zu einem Abo angelegt? Die erste Lieferung aus der Kasse hängt
 * nur über den Zyklus am Vertrag; ein von Hand angelegtes Abo (S5) beginnt mit Lieferung 1 vom
 * Planer – auch die zählt hier.
 */
export function isRenewal(order: Pick<Order, "subscriptionContractId" | "subscriptionCycle">) {
  return order.subscriptionContractId !== null;
}

/**
 * Verlängerung bezahlt (Mollie-Webhook oder Zahlungseingang von Hand): Lieferung zählen, nächsten
 * Termin setzen oder das Abo beenden. Läuft in der Transaktion, die die Bestellung auf „bezahlt“
 * setzt; die Bestellung ist dort schon gesperrt.
 */
export async function completeRenewal(
  tx: Tx,
  tenantId: string,
  order: Order,
  now = new Date(),
  /** Neue erste Zahlung über „Zahlungsart aktualisieren“: das Abo bucht künftig über dieses Mandat */
  mandate: { customerId: string | null; mandateId: string | null } | null = null,
): Promise<void> {
  const cycle = order.subscriptionCycle!;
  await tx
    .update(subscriptionCycles)
    .set({ status: "paid", lastError: null, retryAt: null, updatedAt: now })
    .where(
      and(
        eq(subscriptionCycles.contractId, order.subscriptionContractId!),
        eq(subscriptionCycles.cycle, cycle),
      ),
    );
  const [contract] = await tx
    .select()
    .from(subscriptionContracts)
    .where(eq(subscriptionContracts.id, order.subscriptionContractId!))
    .for("update");
  if (contract) {
    const deliveries = contract.deliveries + 1;
    // Prepaid (S7): bezahlter Block deckt diese und die folgenden Lieferungen
    const block = prepaidState(contract, deliveries) === "block";
    const prepaidThrough = block
      ? deliveries + contract.terms.prepaid!.deliveries - 1
      : contract.prepaidThrough;
    const current = {
      ...contract,
      prepaidThrough,
      prepaidRenew: block ? false : contract.prepaidRenew,
    };
    const done = finished(current, deliveries);
    const newMandate =
      contract.paymentMode === "charge" &&
      mandate?.mandateId &&
      mandate.customerId &&
      mandate.mandateId !== contract.mollieMandateId;
    await tx
      .update(subscriptionContracts)
      .set({
        deliveries,
        nextAt: done ? null : dateAfter(contract, cycle),
        // Nach endgültig gescheiterter Abbuchung pausiert – mit neuer Zahlung läuft es weiter
        ...(contract.status === "paused" && !done ? { status: "active" as const } : {}),
        ...(newMandate
          ? { mollieCustomerId: mandate.customerId, mollieMandateId: mandate.mandateId }
          : {}),
        ...(block ? { prepaidThrough, prepaidRenew: false } : {}),
        updatedAt: now,
      })
      .where(eq(subscriptionContracts.id, contract.id));
    if (!done && prepaidThrough !== null && deliveries === prepaidThrough - 1) {
      await notePrepaidEnding(tx, tenantId, current);
    }
    if (newMandate) {
      await addEvent(tx, tenantId, contract.id, "payment_method_updated", { orderId: order.id });
    }
    await addEvent(tx, tenantId, contract.id, "renewed", {
      cycle,
      orderId: order.id,
      orderNumber: order.number,
      total: order.total,
    });
    if (done) {
      await endContract(
        tx,
        tenantId,
        { ...contract, deliveries },
        contract.status === "cancelled" ? "Gekündigt" : "Alle Lieferungen erfolgt",
        now,
        // Die Bestätigung dieser Lieferung sagt schon, dass es die letzte war
        false,
        dateAfter(contract, cycle),
      );
    }
  }
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_renewal",
    orderId: order.id,
  });
  // Abbuchung: Händler erfährt jetzt davon. Rechnungsmodus: er bekam den Hinweis schon beim
  // Anlegen und hat den Zahlungseingang selbst gebucht.
  if (order.paymentProvider === "mollie") {
    await enqueueOrderMails(tx, tenantId, order.id, ["order_notification"]);
  }
}

/**
 * Abbuchung abgelehnt (oder nicht möglich). Solange Versuche übrig sind (Einstellung, Standard 1,
 * 3 und 7 Tage nach dem Termin), bleibt die Bestellung offen und der Planer bucht zum nächsten
 * Termin erneut ab; der Kunde kann vorher selbst zahlen („Zahlungsart aktualisieren“). Nach dem
 * letzten Versuch: Bestellung storniert, Bestand frei, Abo pausiert oder beendet (Einstellung).
 * `final` erzwingt das Ende sofort (kein Mandat, Mollie getrennt).
 */
export async function failRenewal(
  tx: Tx,
  tenantId: string,
  order: Order,
  reason: string,
  now = new Date(),
  options: { final?: boolean } = {},
): Promise<"retry" | "failed" | null> {
  const contractId = order.subscriptionContractId!;
  const [cycle] = await tx
    .select()
    .from(subscriptionCycles)
    .where(
      and(
        eq(subscriptionCycles.contractId, contractId),
        eq(subscriptionCycles.cycle, order.subscriptionCycle!),
        eq(subscriptionCycles.status, "scheduled"),
      ),
    )
    .for("update");
  if (!cycle) return null;
  const settings = await getSubscriptionSettings(tx);
  const attempts = cycle.attempts + 1;
  const where = and(
    eq(subscriptionCycles.contractId, contractId),
    eq(subscriptionCycles.cycle, cycle.cycle),
  );

  if (!options.final && attempts <= settings.retryDays.length) {
    const planned = new Date(cycle.dueAt.getTime() + settings.retryDays[attempts - 1]! * DAY_MS);
    // Termin schon vorbei (späte Ablehnung einer Lastschrift): frühestens in einer Stunde
    const retryAt = new Date(Math.max(planned.getTime(), now.getTime() + 60 * 60 * 1000));
    await tx
      .update(subscriptionCycles)
      .set({ attempts, lastError: reason, retryAt, updatedAt: now })
      .where(where);
    // Zahlung gilt als erledigt: die nächste Abbuchung oder die Zahlung des Kunden legt eine neue an
    await tx
      .update(orders)
      .set({ paymentRef: null, updatedAt: now })
      .where(eq(orders.id, order.id));
    await addEvent(tx, tenantId, contractId, "payment_failed", {
      cycle: cycle.cycle,
      orderId: order.id,
      reason,
      attempt: attempts,
      retryAt: retryAt.toISOString(),
    });
    await enqueueSubscriptionMail(tx, tenantId, {
      template: "subscription_payment_failed",
      orderId: order.id,
      final: false,
    });
    return "retry";
  }

  await tx
    .update(subscriptionCycles)
    .set({ status: "failed", attempts, lastError: reason, retryAt: null, updatedAt: now })
    .where(where);
  await cancelOrder(tx, tenantId, order.id);
  const cancel = settings.afterFailure === "cancel";
  await tx
    .update(subscriptionContracts)
    .set(
      cancel
        ? { status: "failed", nextAt: null, updatedAt: now }
        : { status: "paused", pausedUntil: null, updatedAt: now },
    )
    .where(
      and(
        eq(subscriptionContracts.id, contractId),
        inArray(subscriptionContracts.status, ["active", "cancelled"]),
      ),
    );
  await addEvent(tx, tenantId, contractId, "payment_failed", {
    cycle: cycle.cycle,
    orderId: order.id,
    reason,
    attempt: attempts,
    final: true,
    then: cancel ? "beendet" : "pausiert",
  });
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_payment_failed",
    orderId: order.id,
    final: true,
  });
  return "failed";
}

/**
 * Zahlung abgebrochen oder abgelaufen (meist: Kunde hat den Zahlungslink nicht abgeschlossen):
 * kein Fehlversuch, die Bestellung bleibt offen. Geplante Wiederholungen laufen weiter.
 */
export async function releaseRenewalPayment(tx: Tx, order: Order, now = new Date()) {
  await tx
    .update(orders)
    .set({ paymentRef: null, updatedAt: now })
    .where(and(eq(orders.id, order.id), eq(orders.status, "new")));
}

/**
 * Verlängerung von Hand storniert (Admin, Bestellung noch offen): Die Lieferung fällt aus, das Abo
 * läuft zum nächsten Termin weiter. Aufgerufen von `cancelOrder`.
 */
export async function skipCancelledRenewal(
  tx: Tx,
  tenantId: string,
  order: Order,
  now = new Date(),
): Promise<void> {
  if (!isRenewal(order)) return;
  const [contract] = await tx
    .select()
    .from(subscriptionContracts)
    .where(eq(subscriptionContracts.id, order.subscriptionContractId!));
  const [cycle] = await tx
    .select()
    .from(subscriptionCycles)
    .where(
      and(
        eq(subscriptionCycles.contractId, order.subscriptionContractId!),
        eq(subscriptionCycles.cycle, order.subscriptionCycle!),
      ),
    );
  if (!contract || cycle?.status !== "scheduled") return;
  await tx
    .update(subscriptionCycles)
    .set({ status: "skipped", lastError: "Bestellung storniert", updatedAt: now })
    .where(
      and(
        eq(subscriptionCycles.contractId, contract.id),
        eq(subscriptionCycles.cycle, cycle.cycle),
      ),
    );
  await tx
    .update(subscriptionContracts)
    .set({ nextAt: dateAfter(contract, cycle.cycle), updatedAt: now })
    .where(
      and(
        eq(subscriptionContracts.id, contract.id),
        inArray(subscriptionContracts.status, ["active", "cancelled"]),
      ),
    );
  await addEvent(tx, tenantId, contract.id, "skipped", {
    cycle: cycle.cycle,
    reason: "Bestellung storniert",
    orderId: order.id,
  });
}

export interface PendingCharge {
  orderId: string;
  /** Mollie-Zahlung schon angelegt → Status abfragen; sonst (neu) abbuchen */
  paymentRef: string | null;
  test: boolean;
}

/**
 * Offene Abbuchungen, um die sich der Planer kümmert: ohne Zahlung seit `staleAfter` (Job ging
 * verloren oder scheiterte) und mit Zahlung, deren Status seit `staleAfter` nicht kam (Webhook
 * erreichte uns nicht, z. B. lokal).
 */
export async function pendingRenewalCharges(
  tx: Tx,
  now: Date,
  staleAfterMs = 60 * 60 * 1000,
): Promise<PendingCharge[]> {
  const before = new Date(now.getTime() - staleAfterMs);
  const queued = tx
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.type, SUBSCRIPTION_CHARGE_JOB),
        inArray(jobs.status, ["queued", "running"]),
        sql`${jobs.payload}->>'orderId' = ${orders.id}::text`,
      ),
    );
  const rows = await tx
    .select({ orderId: orders.id, paymentRef: orders.paymentRef, test: orders.test })
    .from(orders)
    .innerJoin(subscriptionContracts, eq(subscriptionContracts.id, orders.subscriptionContractId))
    .innerJoin(
      subscriptionCycles,
      and(
        eq(subscriptionCycles.contractId, orders.subscriptionContractId),
        eq(subscriptionCycles.cycle, orders.subscriptionCycle),
      ),
    )
    .where(
      and(
        sql`${orders.subscriptionCycle} > 1`,
        eq(orders.status, "new"),
        eq(subscriptionContracts.paymentMode, "charge"),
        lte(orders.updatedAt, before),
        // Nach einer Ablehnung wartet die Bestellung auf ihren Termin (Schritt 3 des Planers)
        isNull(subscriptionCycles.retryAt),
        or(sql`${orders.paymentRef} is not null`, sql`not exists (${queued})`),
      ),
    );
  return rows;
}

/** Abbuchungs-Job erneut einreihen (Planer) */
export async function requeueCharge(tx: Tx, tenantId: string, orderId: string): Promise<void> {
  await tx
    .insert(jobs)
    .values({ tenantId, type: SUBSCRIPTION_CHARGE_JOB, status: "queued", payload: { orderId } });
}

/**
 * Alles, was die Abbuchung braucht: Bestellung (gesperrt bis zum Ende der Transaktion), Vertrag
 * mit Mandat und Zahl der Fehlversuche (für den Idempotenz-Schlüssel je Versuch). Abbuchung und
 * Zahlungslink des Kunden sperren beide die Bestellung – so entsteht nie eine zweite Zahlung.
 */
export async function lockRenewalPayment(tx: Tx, orderId: string, lock = true) {
  const query = tx
    .select({ order: orders, contract: subscriptionContracts, cycle: subscriptionCycles })
    .from(orders)
    .innerJoin(subscriptionContracts, eq(subscriptionContracts.id, orders.subscriptionContractId))
    .innerJoin(
      subscriptionCycles,
      and(
        eq(subscriptionCycles.contractId, orders.subscriptionContractId),
        eq(subscriptionCycles.cycle, orders.subscriptionCycle),
      ),
    )
    .where(eq(orders.id, orderId));
  const [row] = lock ? await query.for("update", { of: [orders] }) : await query;
  return row ?? null;
}

/**
 * Darf der Kunde diese Verlängerung selbst bezahlen (Bestellseite)? Im Rechnungsmodus immer,
 * bei Abbuchung erst nach einem Fehlversuch – sonst bucht der Planer ohnehin ab.
 */
export function canPayRenewal(state: NonNullable<Awaited<ReturnType<typeof lockRenewalPayment>>>) {
  const { order, contract, cycle } = state;
  return (
    order.status === "new" &&
    !order.paymentRef &&
    cycle.status === "scheduled" &&
    (contract.paymentMode === "invoice" || cycle.attempts > 0)
  );
}

/**
 * Alles für die Abo-Mails (S3): Abo, Shop, Firma, Inhaber – dazu die Bestellung (Verlängerung)
 * oder der Zyklus mit dem Preis der kommenden Lieferung (Erinnerung, Ausfall).
 */
export async function getSubscriptionMailContext(
  tx: Tx,
  ref: { contractId: string; cycle?: number } | { orderId: string },
) {
  let order: Order | null = null;
  let contractId: string;
  if ("orderId" in ref) {
    const [row] = await tx.select().from(orders).where(eq(orders.id, ref.orderId));
    if (!row?.subscriptionContractId) return null;
    order = row;
    contractId = row.subscriptionContractId;
  } else contractId = ref.contractId;
  const [contract] = await tx
    .select()
    .from(subscriptionContracts)
    .where(eq(subscriptionContracts.id, contractId));
  if (!contract) return null;
  const cycleNo = order?.subscriptionCycle ?? ("cycle" in ref ? ref.cycle : undefined);
  const [cycle] =
    cycleNo === undefined
      ? []
      : await tx
          .select()
          .from(subscriptionCycles)
          .where(
            and(
              eq(subscriptionCycles.contractId, contractId),
              eq(subscriptionCycles.cycle, cycleNo),
            ),
          );
  const items = order
    ? await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id))
    : [];
  // Testabo (Shop im Entwurf beim Abschluss): Mails tragen „[Test]“, auch ohne Bestellung
  const [first] = await tx
    .select({ test: orders.test })
    .from(subscriptionCycles)
    .innerJoin(orders, eq(orders.id, subscriptionCycles.orderId))
    .where(and(eq(subscriptionCycles.contractId, contractId), eq(subscriptionCycles.cycle, 1)));
  const [shop] = await tx
    .select({ name: shops.name, slug: shops.slug, status: shops.status })
    .from(shops)
    .where(eq(shops.id, contract.shopId));
  const shopStatus = shop?.status;
  const [company] = await tx.select().from(companyProfiles);
  const [owner] = await tx
    .select({ email: user.email })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.role, "owner"))
    .limit(1);
  // Zahlungslink auf der Bestellseite gibt es nur mit verbundenem Mollie
  const [mollie] = await tx
    .select({ provider: paymentAccounts.provider })
    .from(paymentAccounts)
    .where(eq(paymentAccounts.provider, "mollie"))
    .limit(1);
  return {
    contract,
    cycle: cycle ?? null,
    mollie: Boolean(mollie),
    order: order ? { ...order, items } : null,
    /** Preis der kommenden Lieferung – nur ohne Bestellung (Erinnerung) */
    quote: order ? null : await renewalQuote(tx, contract),
    /**
     * Prepaid (S7): erste Lieferung nach dem bezahlten Block – bei „endet“ als neuer Block (Preis
     * zum Verlängern), bei „läuft weiter“ je Lieferung
     */
    afterPrepaid:
      order || !contract.terms.prepaid || contract.prepaidThrough === null
        ? null
        : await renewalQuote(
            tx,
            { ...contract, prepaidRenew: contract.terms.prepaid.after === "end" },
            contract.prepaidThrough + 1,
          ),
    // Ohne Bestellung aus der Kasse (von Hand angelegt): Test, solange der Shop im Entwurf ist
    test: order?.test ?? first?.test ?? shopStatus !== "live",
    shop: shop!,
    company: company ?? null,
    ownerEmail: owner?.email ?? null,
  };
}
