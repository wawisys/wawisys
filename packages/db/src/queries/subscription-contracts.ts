import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  companyProfiles,
  discountCodes,
  jobs,
  memberships,
  orderItems,
  orders,
  products,
  shops,
  subscriptionCancellations,
  subscriptionContracts,
  subscriptionCycles,
  subscriptionLines,
  user,
  variants,
} from "../schema/index.js";
import {
  cancellationEffectiveAfter,
  initialSchedule,
  withoutPrepaidNote,
  type CouponDiscount,
  type PlanTerms,
} from "../subscription-rules.js";
import { getSubscriptionSettings } from "./selling-plans.js";
import { notePrepaidEnding } from "./subscription-renewals.js";
import { syncMembers } from "./membership.js";
import { recordSubscriptionEvent } from "./subscription-events.js";

/* Kundenabos (Phase S). Alle Funktionen erwarten withTenant. */

export type SubscriptionContract = typeof subscriptionContracts.$inferSelect;

export interface ContractPayment {
  mode: "charge" | "invoice";
  /** Mollie-Kunde (cst_…) und Mandat (mdt_…) aus der ersten Zahlung */
  mollieCustomerId?: string | null;
  mollieMandateId?: string | null;
}

/**
 * Verträge aus der ersten, jetzt bezahlten Bestellung anlegen – je Abo-Plan einer, mit den
 * Bedingungen aus der Bestellung (Momentaufnahme), Lieferung 1 als bezahlter Zyklus und dem
 * nächsten Termin. Läuft in derselben Transaktion wie „bezahlt“; ein zweiter Aufruf für dieselbe
 * Bestellung legt nichts an (Webhook und Rückkehr des Kunden kommen oft gleichzeitig).
 */
export async function createContractsForOrder(
  tx: Tx,
  tenantId: string,
  orderId: string,
  payment: ContractPayment,
  now = new Date(),
): Promise<SubscriptionContract[]> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  if (!order) return [];
  const items = await tx
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.title));
  const subscribed = items.filter((i) => i.subscriptionTerms && i.variantId);
  if (subscribed.length === 0) return [];
  const [done] = await tx
    .select({ id: subscriptionCycles.contractId })
    .from(subscriptionCycles)
    .where(eq(subscriptionCycles.orderId, orderId))
    .limit(1);
  if (done) return [];

  // Je Plan ein Vertrag; ist der Plan inzwischen gelöscht, zählen die gleichen Bedingungen
  const groups = new Map<
    string,
    { planId: string | null; terms: PlanTerms; items: typeof subscribed }
  >();
  for (const item of subscribed) {
    const key = item.sellingPlanId ?? JSON.stringify(item.subscriptionTerms);
    const group = groups.get(key) ?? {
      planId: item.sellingPlanId,
      terms: item.subscriptionTerms!,
      items: [],
    };
    group.items.push(item);
    groups.set(key, group);
  }

  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`subscription_number:${tenantId}`}))`,
  );
  const [max] = await tx
    .select({ n: sql<number | null>`max(${subscriptionContracts.number})` })
    .from(subscriptionContracts);
  let number = max?.n ?? 0;
  // Grundpreis wie in der Kasse gezeigt festhalten – Folgepreise ändern sich nicht stillschweigend
  const listPrices = new Map(
    (
      await tx
        .select({ id: variants.id, price: variants.priceGross })
        .from(variants)
        .where(
          inArray(
            variants.id,
            subscribed.map((i) => i.variantId!),
          ),
        )
    ).map((v) => [v.id, v.price]),
  );

  const curated = new Set(
    (
      await tx
        .select({ id: variants.id, box: products.box })
        .from(variants)
        .innerJoin(products, eq(products.id, variants.productId))
        .where(
          inArray(
            variants.id,
            subscribed.map((i) => i.variantId!),
          ),
        )
    )
      .filter((v) => v.box?.kind === "curated")
      .map((v) => v.id),
  );
  // Rabattcode (P2 Schritt 2): Prozent-Code, der auch für Folgelieferungen gilt
  const [code] = order.discountCode
    ? await tx.select().from(discountCodes).where(eq(discountCodes.code, order.discountCode))
    : [];
  const couponDiscount: CouponDiscount | null =
    code && code.kind === "percent" && code.subscriptionScope !== "first"
      ? {
          code: code.code,
          percent: code.value,
          toDelivery: code.subscriptionScope === "limited" ? code.subscriptionDeliveries : null,
        }
      : null;
  const created: SubscriptionContract[] = [];
  for (const { planId, terms: planned, items: lines } of groups.values()) {
    // Geschenk-Abo (S7): nur Prepaid; es endet nach dem Block – sonst zahlte der Schenkende weiter
    const giftInfo = planned.prepaid ? order.giftInfo : null;
    const terms: PlanTerms =
      giftInfo && planned.prepaid
        ? { ...planned, prepaid: { ...planned.prepaid, after: "end" } }
        : planned;
    const ended = terms.maxDeliveries === 1;
    const [contract] = await tx
      .insert(subscriptionContracts)
      .values({
        tenantId,
        shopId: order.shopId,
        number: ++number,
        customerId: order.customerId,
        email: order.email,
        status: ended ? "ended" : "active",
        sellingPlanId: planId,
        terms,
        paymentMode: payment.mode,
        mollieCustomerId: payment.mollieCustomerId ?? null,
        mollieMandateId: payment.mollieMandateId ?? null,
        shippingAddress: order.shippingAddress,
        billingAddress: order.billingAddress,
        startedAt: now,
        // Probezeit und feste Termine (S7) setzen den Takt-Anker
        nextAt: ended ? null : initialSchedule(terms, now).second,
        scheduleAnchor: ended ? null : initialSchedule(terms, now).scheduleAnchor,
        anchorCycle: ended ? null : initialSchedule(terms, now).anchorCycle,
        deliveries: 1,
        prepaidThrough: terms.prepaid?.deliveries ?? null,
        giftInfo,
        couponDiscount,
      })
      .returning();
    await tx.insert(subscriptionLines).values(
      lines.map((l, position) => ({
        tenantId,
        contractId: contract!.id,
        variantId: l.variantId,
        sku: l.sku,
        title: l.title,
        // Kuratierte Box (S7): Inhalt kommt je Monat neu, nichts festhalten
        label: curated.has(l.variantId!) ? "" : withoutPrepaidNote(l.label),
        selection: curated.has(l.variantId!) ? null : l.selection,
        quantity: l.quantity,
        basePrice: listPrices.get(l.variantId!) ?? null,
        position,
      })),
    );
    await tx.insert(subscriptionCycles).values({
      tenantId,
      contractId: contract!.id,
      cycle: 1,
      status: "paid",
      dueAt: now,
      orderId,
    });
    await recordSubscriptionEvent(tx, {
      tenantId,
      contractId: contract!.id,
      type: "created",
      actor: "customer",
      details: {
        orderId,
        orderNumber: order.number,
        paymentMode: payment.mode,
        ...(couponDiscount ? { coupon: couponDiscount } : {}),
        ...(payment.mode === "charge" && !payment.mollieMandateId
          ? { warning: "Kein Mandat in der ersten Zahlung" }
          : {}),
      },
    });
    if (giftInfo?.recipientEmail) {
      await tx.insert(jobs).values({
        tenantId,
        type: "mail",
        status: "queued",
        payload: { template: "subscription_gift", contractId: contract!.id },
      });
    }
    if (contract!.prepaidThrough === 2) await notePrepaidEnding(tx, tenantId, contract!);
    created.push(contract!);
  }
  // Mitgliedschaft (S8): Merkmal am Kunden sofort, nicht erst mit dem nächsten Planerlauf
  if (created.some((c) => c.terms.membership))
    await syncMembers(tx, tenantId, now, [...new Set(created.map((c) => c.email))]);
  return created;
}

/** Verträge, die aus einer Bestellung entstanden sind (Lieferung 1), für Mails und Statusseite */
export async function contractsForOrder(tx: Tx, orderId: string): Promise<SubscriptionContract[]> {
  const cycles = await tx
    .select({ contractId: subscriptionCycles.contractId })
    .from(subscriptionCycles)
    .where(and(eq(subscriptionCycles.orderId, orderId), eq(subscriptionCycles.cycle, 1)));
  if (cycles.length === 0) return [];
  return tx
    .select()
    .from(subscriptionContracts)
    .where(
      inArray(
        subscriptionContracts.id,
        cycles.map((c) => c.contractId),
      ),
    )
    .orderBy(asc(subscriptionContracts.number));
}

/** Storno der ersten Bestellung: Verträge daraus enden sofort, ohne weitere Lieferung */
export async function endContractsOfFirstOrder(
  tx: Tx,
  tenantId: string,
  orderId: string,
  now = new Date(),
): Promise<void> {
  for (const contract of await contractsForOrder(tx, orderId)) {
    if (contract.status === "ended") continue;
    await tx
      .update(subscriptionContracts)
      .set({ status: "ended", nextAt: null, updatedAt: now })
      .where(eq(subscriptionContracts.id, contract.id));
    await recordSubscriptionEvent(tx, {
      tenantId,
      contractId: contract.id,
      type: "ended",
      actor: "system",
      details: { reason: "Erste Bestellung storniert", orderId },
    });
  }
}

export interface OrderSubscription {
  name: string;
  terms: PlanTerms;
  /** Vertragsnummer; null, solange die erste Lieferung nicht bezahlt ist (Vorkasse) */
  contractNumber: number | null;
  startedAt: Date;
  lines: { title: string; listPrice: number; quantity: number }[];
}

/**
 * Abos einer Bestellung für die Bestätigungsmail – aus den Verträgen, sonst (Vorkasse, noch nicht
 * bezahlt) aus den Bestellpositionen mit dem aktuellen Artikelpreis.
 */
export async function subscriptionsForOrder(tx: Tx, orderId: string): Promise<OrderSubscription[]> {
  const contracts = await contractsForOrder(tx, orderId);
  if (contracts.length > 0) {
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
    return contracts.map((c) => ({
      name: c.terms.name,
      terms: c.terms,
      contractNumber: c.number,
      startedAt: c.startedAt,
      lines: lines
        .filter((l) => l.contractId === c.id)
        .map((l) => ({ title: l.title, listPrice: l.basePrice ?? 0, quantity: l.quantity })),
    }));
  }
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  const items = (await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId))).filter(
    (i) => i.subscriptionTerms && i.variantId,
  );
  if (!order || items.length === 0) return [];
  const prices = new Map(
    (
      await tx
        .select({ id: variants.id, price: variants.priceGross })
        .from(variants)
        .where(
          inArray(
            variants.id,
            items.map((i) => i.variantId!),
          ),
        )
    ).map((v) => [v.id, v.price]),
  );
  const groups = new Map<string, OrderSubscription>();
  for (const item of items) {
    const key = item.sellingPlanId ?? JSON.stringify(item.subscriptionTerms);
    const group = groups.get(key) ?? {
      name: item.subscriptionTerms!.name,
      terms: item.subscriptionTerms!,
      contractNumber: null,
      startedAt: order.createdAt,
      lines: [],
    };
    group.lines.push({
      title: item.title,
      listPrice: prices.get(item.variantId!) ?? item.unitPrice,
      quantity: item.quantity,
    });
    groups.set(key, group);
  }
  return [...groups.values()];
}

export type SubscriptionCancellation = typeof subscriptionCancellations.$inferSelect;

export interface CancellationInput {
  name: string;
  email: string;
  contract: string;
  kind: "ordinary" | "extraordinary";
  reason: string;
  /** JJJJ-MM-TT oder null = zum nächstmöglichen Termin */
  effectiveDate: string | null;
  /**
   * Nicht sofort wirken lassen, sondern dem Händler zur Prüfung geben – etwa wenn für diese
   * E-Mail-Adresse schon mehrere Versuche kamen (jemand probiert Abo-Nummern durch).
   */
  reviewOnly?: boolean;
}

export interface CancellationResult {
  cancellation: SubscriptionCancellation;
  /** Bei sofort wirksamer Kündigung: nach welcher Lieferung das Abo endet */
  endsAfterDelivery: number | null;
}

/**
 * Kündigung über den Kündigungsbutton (§ 312k BGB) speichern. Passt sie zu einem laufenden Abo
 * (Nummer und E-Mail) und ist sie ordentlich zum nächstmöglichen Termin, wirkt sie sofort – zur
 * nächsten Lieferung, frühestens zum Ende der Mindestlaufzeit. Sonst prüft der Händler. Die
 * Eingangsbestätigung und der Hinweis an den Händler gehen als Mail-Jobs raus.
 */
export async function createSubscriptionCancellation(
  tx: Tx,
  tenantId: string,
  input: CancellationInput,
  now = new Date(),
  /** Woher die Kündigung kam – steht im Verlauf (Kundenportal ab S4) */
  via = "Kündigungsbutton",
  /** Zusätzlich in den Verlauf, z. B. Grund und abgelehntes Angebot (S6) */
  details: Record<string, unknown> = {},
): Promise<CancellationResult> {
  const email = input.email.trim().toLowerCase();
  const number = Number(/\d{1,9}/.exec(input.contract)?.[0] ?? Number.NaN);
  const [contract] = Number.isFinite(number)
    ? await tx
        .select()
        .from(subscriptionContracts)
        .where(
          and(
            eq(subscriptionContracts.number, number),
            sql`lower(${subscriptionContracts.email}) = ${email}`,
          ),
        )
        .for("update")
    : [];
  const apply =
    contract &&
    !input.reviewOnly &&
    (contract.status === "active" || contract.status === "paused") &&
    input.kind === "ordinary" &&
    input.effectiveDate === null;
  let endsAfterDelivery: number | null = null;
  if (apply) {
    endsAfterDelivery = cancellationEffectiveAfter(
      contract.terms,
      contract.deliveries,
      contract.prepaidThrough,
    );
    await tx
      .update(subscriptionContracts)
      .set({
        status: "cancelled",
        cancelledAt: now,
        endsAfterDelivery,
        // Prepaid (S7): ein im Portal gekaufter, noch nicht bezahlter Block entfällt
        prepaidRenew: false,
        cancelReason: input.reason.trim() || null,
        // Keine Lieferung mehr offen: kein nächster Termin
        nextAt: endsAfterDelivery <= contract.deliveries ? null : contract.nextAt,
        // Mitgliedschaft (S8): bezahlt bis zum nächsten Termin – so lange bleibt der Zugang
        accessUntil:
          endsAfterDelivery <= contract.deliveries &&
          contract.terms.membership &&
          contract.status !== "paused"
            ? contract.nextAt
            : null,
        updatedAt: now,
      })
      .where(eq(subscriptionContracts.id, contract.id));
    await recordSubscriptionEvent(tx, {
      tenantId,
      contractId: contract.id,
      type: "cancelled",
      actor: "customer",
      details: { ...details, via, endsAfterDelivery },
    });
  }
  const [cancellation] = await tx
    .insert(subscriptionCancellations)
    .values({
      tenantId,
      contractId: contract?.id ?? null,
      name: input.name.trim(),
      email,
      contract: input.contract.trim(),
      kind: input.kind,
      reason: input.reason.trim(),
      effectiveDate: input.effectiveDate,
      applied: Boolean(apply),
      receivedAt: now,
    })
    .returning();
  await tx.insert(jobs).values(
    ["cancellation_confirmation", "cancellation_notification"].map((template) => ({
      tenantId,
      type: "mail",
      status: "queued" as const,
      payload: { template, cancellationId: cancellation!.id },
    })),
  );
  return { cancellation: cancellation!, endsAfterDelivery };
}

/** Alles für die Mails zur Kündigung: Kündigung, Abo (falls zugeordnet), Shop, Händler */
export async function getCancellationMailContext(tx: Tx, cancellationId: string) {
  const [cancellation] = await tx
    .select()
    .from(subscriptionCancellations)
    .where(eq(subscriptionCancellations.id, cancellationId));
  if (!cancellation) return null;
  const [contract] = cancellation.contractId
    ? await tx
        .select()
        .from(subscriptionContracts)
        .where(eq(subscriptionContracts.id, cancellation.contractId))
    : [];
  const [shop] = contract
    ? await tx
        .select({ name: shops.name, slug: shops.slug })
        .from(shops)
        .where(eq(shops.id, contract.shopId))
    : await tx.select({ name: shops.name, slug: shops.slug }).from(shops).limit(1);
  const [company] = await tx.select().from(companyProfiles);
  const [owner] = await tx
    .select({ email: user.email })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.role, "owner"))
    .limit(1);
  return {
    cancellation,
    contract: contract ?? null,
    shop: shop!,
    company: company ?? null,
    ownerEmail: owner?.email ?? null,
  };
}

/**
 * Braucht der Shop den Kündigungsbutton (§ 312k BGB)? Ja, solange Abos verkauft werden oder noch
 * ein Abo läuft – auch wenn der Händler Abos inzwischen ausgeschaltet hat.
 */
export async function needsCancelButton(tx: Tx): Promise<boolean> {
  if ((await getSubscriptionSettings(tx)).enabled) return true;
  const [running] = await tx
    .select({ id: subscriptionContracts.id })
    .from(subscriptionContracts)
    .where(inArray(subscriptionContracts.status, ["active", "paused", "cancelled"]))
    .limit(1);
  return Boolean(running);
}
