import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { enqueueBillingMail } from "./billing.js";
import { tenantLimits } from "./limits.js";
import { countOrdersThisMonth } from "./usage.js";
import { includedTax, taxBreakdown } from "../order-rules.js";
import { offerLabel } from "../offer-rules.js";
import type { AppliedDiscount } from "../discount-rules.js";
import { withPrepaidNote, type GiftInfo, type PlanTerms } from "../subscription-rules.js";
import { cartTotals, zoneForCountry } from "../shipping-rules.js";
import {
  batchOffers,
  cartItems,
  carts,
  companyProfiles,
  customers,
  jobs,
  memberships,
  orderItems,
  orders,
  shipments,
  shops,
  user,
  type Address,
} from "../schema/index.js";
import {
  addToCart,
  CartError,
  createCart,
  getCart,
  listShippingZones,
  type CartLine,
  type CartLinePlan,
} from "./cart.js";
import { bookBox } from "./boxes.js";
import {
  quoteDiscount,
  redeemDiscountCode,
  releaseDiscountCode,
  setCartDiscountCode,
} from "./discounts.js";
import { createCustomer } from "./customers.js";
import { priceGroupOf } from "./customer-groups.js";
import { membershipOf } from "./membership.js";
import {
  createContractsForOrder,
  subscriptionsForOrder,
  endContractsOfFirstOrder,
} from "./subscription-contracts.js";
import { bookStock, NegativeStockError } from "./stock.js";
import {
  addGift,
  completeRenewal,
  failRenewal,
  giftFor,
  isRenewal,
  releaseRenewalPayment,
  skipCancelledRenewal,
} from "./subscription-renewals.js";
import { MANDATE_REFUND_JOB } from "./subscription-portal.js";
import { noteAdsConversion } from "./chatgpt-ads.js";
import { scheduleReviewRequest } from "./review-requests.js";
import { enqueueEvent } from "./webhooks.js";
import { finalShipment, listShipments, shippableItems } from "./shipments.js";
import { INVOICE_PROVIDER, invoiceCustomer } from "./invoicing.js";
import { creditProblem, invoiceDueAt } from "../dunning-rules.js";

/* Bestellungen. Alle Funktionen erwarten withTenant. */

/** Bedingungen ohne die Plan-ID – die steht in einer eigenen Spalte */
function planTermsOf({ id: _id, ...terms }: CartLinePlan): PlanTerms {
  return terms;
}

export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;

export const FIRST_ORDER_NUMBER = 1001;
export const MAIL_JOB = "mail";
/** Rechnung erstellen und danach die Versandmail mit Rechnung schicken (apps/admin) */
export const INVOICE_JOB = "invoice";

export class OrderError extends Error {}

export interface PlaceOrderInput {
  tenantId: string;
  shopId: string;
  cartId: string;
  email: string;
  phone: string | null;
  billingAddress: Address;
  shippingAddress: Address;
  paymentProvider: string;
  note: string;
  test: boolean;
  smallBusiness: boolean;
  /**
   * Online-Zahlung: Mails erst, wenn der Anbieter „bezahlt“ meldet (applyPaymentStatus) –
   * sonst bekäme der Kunde eine Bestätigung für eine abgebrochene Zahlung.
   */
  awaitPayment?: boolean;
  /**
   * Abo-Positionen annehmen (Sprint S2). Nur die Kasse mit Mandats-Zahlung setzt das – ohne
   * entstünde ein Abo, das sich nie verlängert.
   */
  allowSubscriptions?: boolean;
  /** Geschenk-Abo (S7): nur mit Prepaid-Plänen; Lieferadresse ist die des Beschenkten */
  giftInfo?: GiftInfo | null;
  /**
   * Im Kundenportal angemeldete Adresse (S8). Nur wenn sie zur Bestell-Adresse passt und Mitglied
   * ist, gelten Mitgliederrabatt und Artikel „nur für Mitglieder“.
   */
  sessionEmail?: string | null;
  /**
   * Zustimmung zum sofortigen Download mit Verlust des Widerrufsrechts (S8, § 356 Abs. 5 BGB);
   * Pflicht, sobald ein Artikel mit Dateien im Korb liegt
   */
  digitalConsent?: boolean;
  /** Häkchen „nach der Lieferung um eine Bewertung bitten“ (R2) */
  reviewConsent?: boolean;
}

/** Nächste Bestellnummer; gesperrt bis zum Commit, damit zwei Bestellungen nie dieselbe bekommen */
export async function nextOrderNumber(tx: Tx, tenantId: string): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`order_number:${tenantId}`}))`);
  const [max] = await tx.select({ n: sql<number | null>`max(${orders.number})` }).from(orders);
  return Math.max((max?.n ?? 0) + 1, FIRST_ORDER_NUMBER);
}

/**
 * Bestellung aus dem Warenkorb – alles in der Transaktion des Aufrufers: Bestellung und Positionen
 * anlegen, Bestand als Verkauf buchen (scheitert, wenn er nicht reicht), Kunde anlegen oder
 * verknüpfen, Korb löschen, Webhook und Mails einreihen. Schlägt etwas fehl, bleibt nichts übrig.
 */
export async function placeOrder(tx: Tx, input: PlaceOrderInput): Promise<Order> {
  const member =
    input.sessionEmail && input.sessionEmail.toLowerCase() === input.email.toLowerCase()
      ? await membershipOf(tx, input.sessionEmail)
      : null;
  // B2B-Preise (C12): Gruppe nur für die angemeldete Adresse, wie der Mitgliederrabatt
  const group =
    input.sessionEmail && input.sessionEmail.toLowerCase() === input.email.toLowerCase()
      ? await priceGroupOf(tx, input.sessionEmail)
      : null;
  // Angebote je Charge (KI Automat Sprint 2) bis zum Commit festhalten: wer eins gleichzeitig
  // beendet, wartet – oder die Bestellung sieht es schon beendet und bricht ab
  await tx.execute(sql`select 1 from ${batchOffers} where ${batchOffers.id} in (
    select ${cartItems.batchOfferId} from ${cartItems} where ${cartItems.cartId} = ${input.cartId}
  ) for share`);
  const cart = await getCart(tx, input.cartId, input.shopId, member, group);
  if (!cart || cart.lines.length === 0) throw new OrderError("Der Warenkorb ist leer.");
  if (!input.allowSubscriptions && cart.lines.some((l) => l.plan)) {
    throw new OrderError("Abos können mit dieser Zahlart nicht abgeschlossen werden.");
  }
  if (input.giftInfo && !cart.lines.some((l) => l.plan?.prepaid)) {
    throw new OrderError("Als Geschenk geht nur ein Abo mit Vorauszahlung.");
  }
  if (input.giftInfo && cart.lines.some((l) => l.plan && !l.plan.prepaid)) {
    throw new OrderError("Ein Geschenk-Abo bitte getrennt von anderen Abos bestellen.");
  }
  const digital = cart.lines.some((l) => l.digital);
  if (digital && !input.digitalConsent) {
    throw new OrderError(
      "Bitte bestätige, dass du die Downloads sofort möchtest und dein Widerrufsrecht damit erlischt.",
    );
  }
  const planProblem = cart.lines.find((l) => l.subscriptionProblem);
  if (planProblem) {
    throw new OrderError(`„${planProblem.productTitle}“: ${planProblem.subscriptionProblem}.`);
  }
  const problem = cart.lines.find((l) => !l.available || l.stock < l.quantity);
  if (problem) {
    throw new OrderError(
      problem.available
        ? `„${problem.productTitle}${problem.label ? ` (${problem.label})` : ""}“: nur noch ${problem.stock} verfügbar.`
        : `„${problem.productTitle}“ ist nicht mehr erhältlich.`,
    );
  }
  const zones = await listShippingZones(tx);
  const zone = zoneForCountry(zones, input.shippingAddress.country);
  // Ohne versendete Position (S8, z. B. nur eine Mitgliedschaft) braucht es keine Versandzone
  if (!zone && cart.lines.some((l) => l.ships))
    throw new OrderError("In dieses Land versenden wir leider nicht.");
  const totals = cartTotals(cart.lines, zone);
  // Kauf auf Rechnung (O2): nur angemeldet (Mail-Link beweist die Adresse) und freigegeben
  const onInvoice = input.paymentProvider === INVOICE_PROVIDER;
  const invoiceBuyer = onInvoice
    ? input.sessionEmail?.toLowerCase() === input.email.toLowerCase()
      ? await invoiceCustomer(tx, input.email)
      : null
    : null;
  if (onInvoice && !invoiceBuyer) {
    throw new OrderError(
      input.sessionEmail
        ? "Kauf auf Rechnung ist für diese E-Mail-Adresse nicht freigeschaltet."
        : "Für Kauf auf Rechnung melde dich bitte zuerst an.",
    );
  }
  if (onInvoice && cart.lines.some((l) => l.plan))
    throw new OrderError("Abos gehen nicht auf Rechnung.");

  const number = await nextOrderNumber(tx, input.tenantId);

  const email = input.email.toLowerCase();
  const [existing] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.email, email));
  const nameParts = input.billingAddress.name.trim().split(/\s+/);
  const customerId =
    existing?.id ??
    (
      await createCustomer(tx, input.tenantId, {
        email,
        firstName: nameParts.length > 1 ? nameParts.slice(0, -1).join(" ") : "",
        lastName: nameParts.at(-1) ?? "",
        company: input.billingAddress.company ?? null,
        phone: input.phone,
        billingAddress: input.billingAddress,
        shippingAddress: null,
        note: "",
      })
    ).id;

  const rate = (r: number) => (input.smallBusiness ? 0 : r);
  const lines = cart.lines.map((l) => {
    const lineTotal = l.priceGross * l.quantity;
    return {
      item: {
        variantId: l.variantId as string | null,
        sku: l.sku,
        title: l.productTitle,
        label: l.plan?.prepaid
          ? withPrepaidNote(l.label, l.plan.prepaid.deliveries)
          : l.offer
            ? [l.label, offerLabel(l.offer.bestBefore)].filter(Boolean).join(" · ")
            : l.label,
        quantity: l.quantity,
        unitPrice: l.priceGross,
        sellingPlanId: l.plan?.id ?? null,
        subscriptionTerms: l.plan ? planTermsOf(l.plan) : null,
        selection: l.selection,
        batchOfferId: l.offer?.id ?? null,
      },
      line: l as CartLine | null,
      lineTotal,
      taxRate: rate(l.taxRate),
      taxAmount: includedTax(lineTotal, rate(l.taxRate)),
    };
  });
  // Einrichtungsgebühr je Plan einmal, als eigene Position mit dem Steuersatz seines ersten Artikels
  const feePlans = new Map<string, CartLine>();
  for (const l of cart.lines) if (l.plan && l.plan.setupFee > 0) feePlans.set(l.plan.id, l);
  for (const l of feePlans.values()) {
    const fee = l.plan!.setupFee;
    lines.push({
      item: {
        variantId: null,
        sku: "",
        title: "Einrichtungsgebühr",
        label: l.plan!.name,
        quantity: 1,
        unitPrice: fee,
        sellingPlanId: l.plan!.id,
        subscriptionTerms: null,
        selection: null,
        batchOfferId: null,
      },
      line: null,
      lineTotal: fee,
      taxRate: rate(l.taxRate),
      taxAmount: includedTax(fee, rate(l.taxRate)),
    });
  }
  // Rabattcode (P2): gilt er für diese Adresse noch? Gesperrt bis zum Commit, damit parallele
  // Bestellungen eine Grenze nicht gemeinsam überschreiten. Verteilt auf alle Zeilen
  // (auch Einrichtungsgebühren), die Steuer sinkt je Satz anteilig.
  let applied: AppliedDiscount | null = null;
  let discountCodeId: string | null = null;
  if (cart.discountCode) {
    const quote = await quoteDiscount(
      tx,
      cart.discountCode,
      lines.map((l) => l.lineTotal),
      { email, lock: true },
    );
    if (!quote.applied) {
      throw new OrderError(`Rabattcode „${quote.input}“: ${quote.problem}`);
    }
    applied = quote.applied;
    discountCodeId = quote.code!.id;
  }
  const priced = lines.map((l, i) => {
    const discount = applied?.lines[i] ?? 0;
    return { ...l, discount, taxAmount: includedTax(l.lineTotal - discount, l.taxRate) };
  });
  const discount = applied?.discount ?? 0;
  const shippingCost = applied?.freeShipping ? 0 : totals.shipping!;
  if (invoiceBuyer) {
    const problem = creditProblem(
      invoiceBuyer.creditLimit,
      invoiceBuyer.open,
      totals.subtotal + shippingCost - discount,
    );
    if (problem) throw new OrderError(problem);
  }
  const [order] = await tx
    .insert(orders)
    .values({
      tenantId: input.tenantId,
      shopId: input.shopId,
      number,
      test: input.test,
      customerId,
      email,
      phone: input.phone,
      billingAddress: input.billingAddress,
      shippingAddress: input.shippingAddress,
      shippingZone: zone?.name ?? null,
      subtotal: totals.subtotal,
      shippingCost,
      discount,
      discountCode: applied?.code ?? null,
      total: totals.subtotal + shippingCost - discount,
      taxes: input.smallBusiness
        ? {}
        : taxBreakdown(
            priced.map((l) => ({ lineTotal: l.lineTotal - l.discount, taxRate: l.taxRate })),
            shippingCost,
          ),
      smallBusiness: input.smallBusiness,
      paymentProvider: input.paymentProvider,
      // Auf Rechnung: gleich „zu versenden“, bezahlt erst mit paidAt
      ...(invoiceBuyer
        ? { status: "paid" as const, paymentTermDays: invoiceBuyer.paymentTermDays }
        : {}),
      note: input.note,
      giftInfo: input.giftInfo ?? null,
      digitalConsentAt: digital ? new Date() : null,
      reviewConsentAt: input.reviewConsent ? new Date() : null,
      ships: cart.lines.some((l) => l.ships),
      statusToken: randomBytes(24).toString("base64url"),
    })
    .returning();

  await tx.insert(orderItems).values(
    priced.map(({ item, lineTotal, taxRate, taxAmount, discount }) => ({
      tenantId: input.tenantId,
      orderId: order!.id,
      ...item,
      taxRate,
      taxAmount,
      lineTotal,
      discount,
    })),
  );
  if (applied && discountCodeId) {
    await redeemDiscountCode(tx, input.tenantId, {
      discountCodeId,
      orderId: order!.id,
      email,
      amount: applied.freeShipping ? totals.shipping! : discount,
    });
  }

  for (const { line } of lines) {
    if (!line) continue;
    try {
      // Abo-Box (S7): der Inhalt geht vom Lager, nicht die Box
      if (line.selection)
        await bookBox(
          tx,
          input.tenantId,
          line.selection,
          line.quantity,
          "sale",
          order!.id,
          `Bestellung ${number}`,
        );
      else
        await bookStock(tx, input.tenantId, {
          variantId: line.variantId,
          quantity: -line.quantity,
          reason: "sale",
          orderId: order!.id,
          note: `Bestellung ${number}`,
          // Angebot je Charge: genau aus dieser Charge (sie zählt nicht im normalen Bestand)
          batchId: line.offer?.batchId ?? null,
        });
    } catch (error) {
      // Jemand war schneller (paralleler Kauf) – ganze Bestellung zurückrollen
      if (error instanceof NegativeStockError) {
        throw new OrderError(
          `„${line.productTitle}${line.label ? ` (${line.label})` : ""}“ ist inzwischen ausverkauft.`,
        );
      }
      throw error;
    }
  }
  // Gratis-Geschenk zur ersten Lieferung (S6), je Plan einmal
  const giftPlans = new Map<string, CartLinePlan>();
  for (const l of cart.lines) if (l.plan?.gift?.delivery === 1) giftPlans.set(l.plan.id, l.plan);
  for (const plan of giftPlans.values()) {
    await addGift(tx, input.tenantId, null, order!.id, 1, await giftFor(tx, plan, 1), {
      note: `Bestellung ${number}`,
      sellingPlanId: plan.id,
      taxRate: rate,
    });
  }

  await tx.delete(cartItems).where(eq(cartItems.cartId, input.cartId));
  await tx.delete(carts).where(eq(carts.id, input.cartId));
  await enqueueEvent(tx, input.tenantId, "order.created", {
    order_id: order!.id,
    number,
    total: order!.total,
    discount: order!.discount,
    discount_code: order!.discountCode,
    test: input.test,
  });
  if (!input.awaitPayment) await enqueueOrderMails(tx, input.tenantId, order!.id);
  if (!input.test) await noteOrderLimit(tx, input.tenantId);
  // Auf Rechnung ohne Paket (S8): gleich erledigt, die Rechnung geht raus
  if (invoiceBuyer) {
    await finishUnshipped(tx, input.tenantId, order!.id);
    const [fresh] = await tx.select().from(orders).where(eq(orders.id, order!.id));
    return fresh!;
  }
  return order!;
}

/**
 * Bestellungen über der Grenze des Tarifs laufen weiter (Zusage auf der Website, T2) – mit der
 * ersten darüber im Monat bekommt der Inhaber einen Hinweis. Genau diese eine löst die Mail aus.
 */
export async function noteOrderLimit(tx: Tx, tenantId: string): Promise<void> {
  const { limits } = await tenantLimits(tx);
  if (limits.ordersPerMonth === null) return;
  if ((await countOrdersThisMonth(tx)) === limits.ordersPerMonth + 1) {
    await enqueueBillingMail(tx, tenantId, {
      template: "order_limit",
      limit: limits.ordersPerMonth,
    });
  }
}

export async function getOrder(
  tx: Tx,
  id: string,
): Promise<(Order & { items: OrderItem[] }) | null> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, id));
  if (!order) return null;
  const items = await tx
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, id))
    .orderBy(asc(orderItems.title));
  return { ...order, items };
}

/** Statusseite ohne Login: Bestellung zum geheimen Token im Shop */
export async function getOrderByToken(tx: Tx, shopId: string, token: string) {
  const [order] = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.statusToken, token), eq(orders.shopId, shopId)));
  return order ? getOrder(tx, order.id) : null;
}

/** Bestellung mit Kennzeichen „gehört zu einem Abo“ (erste Lieferung oder Verlängerung) */
export type OrderListItem = Order & { subscription: boolean };

const isSubscriptionOrder = sql<boolean>`exists (select 1 from subscription_cycles y
  where y.order_id = ${orders.id})`;

export async function listOrders(
  tx: Tx,
  options: {
    status?: Order["status"];
    limit?: number;
    since?: Date;
    /** Nur Abo-Bestellungen (erste Lieferung und Verlängerungen) */
    subscription?: boolean;
    /** Nur Bestellungen dieses Kunden (Kundenseite im Admin) */
    customerId?: string;
    /** Nur bezahlte mit Teilsendungen, bei denen noch etwas fehlt (Versand ausbauen) */
    partial?: boolean;
  } = {},
): Promise<OrderListItem[]> {
  return tx
    .select({ ...getTableColumns(orders), subscription: isSubscriptionOrder })
    .from(orders)
    .where(
      and(
        options.status ? eq(orders.status, options.status) : undefined,
        options.since ? sql`${orders.createdAt} >= ${options.since.toISOString()}` : undefined,
        options.subscription ? isSubscriptionOrder : undefined,
        options.customerId ? eq(orders.customerId, options.customerId) : undefined,
        options.partial
          ? and(eq(orders.status, "paid"), sql`${orders.partiallyShippedAt} is not null`)
          : undefined,
      ),
    )
    .orderBy(desc(orders.createdAt))
    .limit(options.limit ?? 100);
}

/** Alles für die Bestellmails: Bestellung, Shop, Firmenprofil und die Adresse des Inhabers */
export async function getOrderMailContext(tx: Tx, orderId: string) {
  const order = await getOrder(tx, orderId);
  if (!order) return null;
  const [shop] = await tx
    .select({
      name: shops.name,
      slug: shops.slug,
      deliveryNoteInMail: shops.deliveryNoteInMail,
    })
    .from(shops)
    .where(eq(shops.id, order.shopId));
  const [company] = await tx.select().from(companyProfiles);
  const [owner] = await tx
    .select({ email: user.email })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.role, "owner"))
    .limit(1);
  return {
    order,
    shop: shop!,
    company: company ?? null,
    ownerEmail: owner?.email ?? null,
    subscriptions: await subscriptionsForOrder(tx, orderId),
    // Teillieferungen (Versand ausbauen): leer, wenn alles in einem Paket ging
    shipments: order.partiallyShippedAt ? await listShipments(tx, orderId) : [],
    shippable: order.partiallyShippedAt ? await shippableItems(tx, orderId) : [],
  };
}

/** Bestätigung an den Kunden und Hinweis an den Händler – Versand über den Worker der Admin-App */
export type OrderMail =
  | "order_confirmation"
  | "order_notification"
  | "order_shipped"
  | "order_cancelled"
  /** Teilsendung (Versand ausbauen), mit `shipmentId` – reiht shipPartial selbst ein */
  | "order_partially_shipped"
  /** Vorkasse-Abo: Zahlung da, Vertrag läuft (die Bestätigung mit den Bedingungen kam schon) */
  | "subscription_started";

export async function enqueueOrderMails(
  tx: Tx,
  tenantId: string,
  orderId: string,
  templates: OrderMail[] = ["order_confirmation", "order_notification"],
): Promise<void> {
  await tx.insert(jobs).values(
    templates.map((template) => ({
      tenantId,
      type: MAIL_JOB,
      status: "queued" as const,
      payload: { template, orderId },
    })),
  );
}

export async function getOrderByPaymentRef(tx: Tx, ref: string): Promise<Order | null> {
  const [order] = await tx.select().from(orders).where(eq(orders.paymentRef, ref));
  return order ?? null;
}

export async function setOrderPayment(
  tx: Tx,
  orderId: string,
  payment: { ref: string; status: string },
): Promise<void> {
  await tx
    .update(orders)
    .set({ paymentRef: payment.ref, paymentStatus: payment.status, updatedAt: new Date() })
    .where(eq(orders.id, orderId));
}

/**
 * Storno: Status „cancelled“ und Bestand zurückbuchen. Nur aus „neu“ oder „bezahlt“; gibt false
 * zurück, wenn es nichts zu tun gab. Eine Erstattung beim Anbieter macht der Aufrufer vorher
 * (apps/admin) und übergibt deren Referenz.
 */
export async function cancelOrder(
  tx: Tx,
  tenantId: string,
  orderId: string,
  options: { refundRef?: string | null; notifyCustomer?: boolean } = {},
): Promise<boolean> {
  const now = new Date();
  const [order] = await tx
    .update(orders)
    .set({
      status: "cancelled",
      cancelledAt: now,
      updatedAt: now,
      ...(options.refundRef ? { refundRef: options.refundRef, refundedAt: now } : {}),
    })
    .where(
      and(
        eq(orders.id, orderId),
        inArray(orders.status, ["new", "paid"]),
        // Nach einer Teilsendung ist ein Teil unterwegs – dann Rücksendung statt Storno
        sql`${orders.partiallyShippedAt} is null`,
      ),
    )
    .returning();
  if (!order) return false;
  // Rabattcode (P2): die Einlösung zählt nicht mehr
  await releaseDiscountCode(tx, orderId);
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  for (const item of items) {
    if (item.selection) {
      await bookBox(
        tx,
        tenantId,
        item.selection,
        item.quantity,
        "cancellation",
        orderId,
        `Storno Bestellung ${order.number}`,
      );
      continue;
    }
    if (!item.variantId) continue; // Variante gelöscht – nichts zurückzubuchen
    await bookStock(tx, tenantId, {
      variantId: item.variantId,
      quantity: item.quantity,
      reason: "cancellation",
      orderId,
      note: `Storno Bestellung ${order.number}`,
    });
  }
  // Erste Lieferung aus der Kasse storniert: Der Vertrag ist damit hinfällig (Bestellungen des
  // Planers – auch Lieferung 1 eines von Hand angelegten Abos – lassen ihn weiterlaufen)
  if (!order.subscriptionContractId) await endContractsOfFirstOrder(tx, tenantId, orderId, now);
  // Verlängerung storniert: diese Lieferung fällt aus, das Abo läuft weiter
  await skipCancelledRenewal(tx, tenantId, order, now);
  await enqueueEvent(tx, tenantId, "order.cancelled", {
    order_id: order.id,
    number: order.number,
    refunded: Boolean(options.refundRef),
    test: order.test,
  });
  if (options.notifyCustomer) await enqueueOrderMails(tx, tenantId, orderId, ["order_cancelled"]);
  return true;
}

/**
 * Zahlungseingang von Hand. Vorkasse: neu → bezahlt. Kauf auf Rechnung (O2): der Status bleibt
 * (zu versenden oder versendet), nur `paidAt` – auf Wunsch mit dem Tag des Eingangs.
 */
export async function markOrderPaid(
  tx: Tx,
  tenantId: string,
  orderId: string,
  paidAt?: Date,
): Promise<boolean> {
  const now = new Date();
  const [invoiceOrder] = await tx
    .update(orders)
    .set({ paidAt: paidAt ?? now, updatedAt: now })
    .where(
      and(
        eq(orders.id, orderId),
        eq(orders.paymentProvider, INVOICE_PROVIDER),
        sql`${orders.paidAt} is null`,
        inArray(orders.status, ["paid", "shipped"]),
      ),
    )
    .returning();
  if (invoiceOrder) {
    await enqueueEvent(tx, tenantId, "order.paid", {
      order_id: invoiceOrder.id,
      number: invoiceOrder.number,
      total: invoiceOrder.total,
      test: invoiceOrder.test,
    });
    await noteAdsConversion(tx, tenantId, invoiceOrder.id, "paid");
    return true;
  }
  const [order] = await tx
    .update(orders)
    .set({ status: "paid", paidAt: paidAt ?? now, updatedAt: now })
    .where(and(eq(orders.id, orderId), eq(orders.status, "new")))
    .returning();
  if (!order) return false;
  if (isRenewal(order)) {
    // Verlängerung im Rechnungsmodus bezahlt: Lieferung zählen, nächster Termin
    await completeRenewal(tx, tenantId, order, now);
  } else {
    // Abo per Vorkasse: der Vertrag entsteht mit dem Zahlungseingang, Verlängerungen per Rechnung
    const contracts = await createContractsForOrder(
      tx,
      tenantId,
      orderId,
      { mode: "invoice" },
      now,
    );
    if (contracts.length > 0) {
      await enqueueOrderMails(tx, tenantId, orderId, ["subscription_started"]);
    }
  }
  await enqueueEvent(tx, tenantId, "order.paid", {
    order_id: order.id,
    number: order.number,
    total: order.total,
    test: order.test,
  });
  await noteAdsConversion(tx, tenantId, order.id, "paid");
  await finishUnshipped(tx, tenantId, order.id);
  return true;
}

/**
 * Bestellung ohne Paket (S8, z. B. nur eine Mitgliedschaft): mit der Zahlung erledigt – wie
 * versendet, nur ohne Sendung. Rechnung und Mail kommen wie beim Versand.
 */
async function finishUnshipped(tx: Tx, tenantId: string, orderId: string): Promise<void> {
  const [order] = await tx
    .select({ ships: orders.ships, status: orders.status })
    .from(orders)
    .where(eq(orders.id, orderId));
  if (order && !order.ships && order.status === "paid")
    await shipOrder(tx, tenantId, orderId, { carrier: null, trackingNumber: null });
}

export const CARRIERS = {
  dhl: "DHL",
  dpd: "DPD",
  hermes: "Hermes",
  gls: "GLS",
  ups: "UPS",
  post: "Deutsche Post",
  other: "Anderer",
} as const;
export type Carrier = keyof typeof CARRIERS;

/**
 * Versand: bezahlt → versendet; ein Job erstellt die Rechnung und schickt sie mit der Versandmail. Ist die Bestellung schon versendet,
 * wird nur die Sendungsnummer korrigiert (ohne neue Mail).
 */
export async function shipOrder(
  tx: Tx,
  tenantId: string,
  orderId: string,
  shipment: { carrier: Carrier | null; trackingNumber: string | null },
  options: { userId?: string | null } = {},
): Promise<"shipped" | "updated" | null> {
  const [current] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  if (!current) return null;
  const now = new Date();
  if (current.status === "shipped") {
    await tx
      .update(orders)
      .set({ ...shipment, updatedAt: now })
      .where(eq(orders.id, orderId));
    // Nach Teillieferungen gehört die Sendungsnummer zur letzten Sendung
    await tx
      .update(shipments)
      .set(shipment)
      .where(and(eq(shipments.orderId, orderId), eq(shipments.final, true)));
    return "updated";
  }
  if (current.status !== "paid") return null;
  // Teillieferungen (Versand ausbauen): der Rest geht als letzte Sendung raus
  const shipmentId = await finalShipment(tx, tenantId, current, {
    ...shipment,
    userId: options.userId,
  });
  // Auf Rechnung (O2): fällig Zahlungsziel-Tage nach dem Versand
  const due =
    current.paymentProvider === INVOICE_PROVIDER && !current.paidAt
      ? { paymentDueAt: invoiceDueAt(now, current.paymentTermDays ?? 14) }
      : {};
  await tx
    .update(orders)
    .set({ ...shipment, ...due, status: "shipped", shippedAt: now, updatedAt: now })
    .where(eq(orders.id, orderId));
  await enqueueEvent(tx, tenantId, "order.shipped", {
    order_id: current.id,
    number: current.number,
    carrier: shipment.carrier,
    tracking_number: shipment.trackingNumber,
    test: current.test,
  });
  await noteAdsConversion(tx, tenantId, orderId, "shipped");
  // Bewertungsanfrage (R2): nur mit Häkchen, geplant ab jetzt
  await scheduleReviewRequest(tx, tenantId, current, now);
  await tx.insert(jobs).values({
    tenantId,
    type: INVOICE_JOB,
    status: "queued",
    payload: { orderId, sendShippedMail: true, ...(shipmentId ? { shipmentId } : {}) },
  });
  return "shipped";
}

/** Link zur Sendungsverfolgung, sofern der Dienst einen festen Aufbau hat */
export function trackingUrl(carrier: string | null, trackingNumber: string | null): string | null {
  if (!carrier || !trackingNumber) return null;
  const n = encodeURIComponent(trackingNumber);
  switch (carrier) {
    case "dhl":
    case "post":
      return `https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=${n}`;
    case "dpd":
      return `https://tracking.dpd.de/status/de_DE/parcel/${n}`;
    case "hermes":
      return `https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation#${n}`;
    case "gls":
      return `https://gls-group.com/DE/de/paketverfolgung?match=${n}`;
    case "ups":
      return `https://www.ups.com/track?loc=de_DE&tracknum=${n}`;
    default:
      return null;
  }
}

export interface OrderStats {
  revenueToday: number;
  revenue30Days: number;
  paidOrders30Days: number;
  open: number;
  toShip: number;
}

/**
 * Kennzahlen fürs Dashboard. Umsatz = bezahlte und versendete Bestellungen nach Zahlungstag
 * (Berliner Zeit), brutto. Testbestellungen nur, wenn ausdrücklich gewünscht (Shop im Entwurf).
 */
export async function orderStats(tx: Tx, options: { includeTest: boolean }): Promise<OrderStats> {
  const test = options.includeTest ? sql`true` : sql`not ${orders.test}`;
  const today = sql`(date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin')`;
  const paid = sql`${orders.status} in ('paid', 'shipped')`;
  const [row] = await tx
    .select({
      revenueToday: sql<number>`coalesce(sum(${orders.total}) filter (where ${paid} and ${orders.paidAt} >= ${today}), 0)::int`,
      revenue30Days: sql<number>`coalesce(sum(${orders.total}) filter (where ${paid} and ${orders.paidAt} >= ${today} - interval '29 days'), 0)::int`,
      paidOrders30Days: sql<number>`(count(*) filter (where ${paid} and ${orders.paidAt} >= ${today} - interval '29 days'))::int`,
      open: sql<number>`(count(*) filter (where ${orders.status} = 'new'))::int`,
      toShip: sql<number>`(count(*) filter (where ${orders.status} = 'paid'))::int`,
    })
    .from(orders)
    .where(test);
  return row!;
}

const FAILED_PAYMENT = ["canceled", "expired", "failed"];
const PAYMENT_FAILURE: Record<string, string> = {
  canceled: "Zahlung abgebrochen",
  expired: "Zahlung abgelaufen",
  failed: "Zahlung abgelehnt",
};

/**
 * Status vom Zahlungsanbieter übernehmen (Webhook oder Rückkehr des Kunden – beides kann
 * kommen, in beliebiger Reihenfolge). „paid“ macht aus einer neuen Bestellung eine bezahlte und
 * verschickt die Mails; Abbruch, Ablauf oder Fehler stornieren sie und geben den Bestand frei.
 * Die Zeile wird gesperrt, damit parallele Meldungen nichts doppelt buchen.
 */
export async function applyPaymentStatus(
  tx: Tx,
  tenantId: string,
  orderId: string,
  status: string,
  /** Mollie-Kunde und Mandat der ersten Zahlung – daraus werden Abo-Verträge mit Abbuchung */
  mandate: { customerId: string | null; mandateId: string | null } | null = null,
): Promise<"paid" | "cancelled" | null> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  if (!order) return null;
  await tx
    .update(orders)
    .set({ paymentStatus: status, updatedAt: new Date() })
    .where(eq(orders.id, orderId));
  if (order.status !== "new") return null;
  if (status === "paid") {
    await tx
      .update(orders)
      .set({ status: "paid", paidAt: new Date() })
      .where(eq(orders.id, orderId));
    await enqueueEvent(tx, tenantId, "order.paid", {
      order_id: order.id,
      number: order.number,
      total: order.total,
      test: order.test,
    });
    await noteAdsConversion(tx, tenantId, orderId, "paid");
    if (isRenewal(order)) {
      // Verlängerung bezahlt (Abbuchung oder Zahlungslink): eigene Mails, nächster Termin
      await completeRenewal(tx, tenantId, order, new Date(), mandate);
      await finishUnshipped(tx, tenantId, orderId);
      return "paid";
    }
    // Abo-Verträge in derselben Transaktion: kein Vertrag ohne bezahlte erste Lieferung
    await createContractsForOrder(tx, tenantId, orderId, {
      mode: "charge",
      mollieCustomerId: mandate?.customerId ?? null,
      mollieMandateId: mandate?.mandateId ?? null,
    });
    // Gratis-Probezeit (S7): für das Mandat wurden 0,01 € abgebucht – sofort erstatten
    if (order.total === 0 && order.paymentRef?.startsWith("tr_")) {
      await tx.insert(jobs).values({
        tenantId,
        type: MANDATE_REFUND_JOB,
        status: "queued",
        payload: {
          paymentRef: order.paymentRef,
          contractNumber: order.number,
          test: order.test,
          description: `Bestellung ${order.number}: Zahlungsart bestätigt`,
        },
      });
    }
    await enqueueOrderMails(tx, tenantId, orderId);
    await finishUnshipped(tx, tenantId, orderId);
    return "paid";
  }
  if (FAILED_PAYMENT.includes(status)) {
    if (!isRenewal(order)) {
      await cancelOrder(tx, tenantId, orderId);
      return "cancelled";
    }
    // Verlängerung: nur eine Ablehnung zählt als Fehlversuch; abgebrochen oder abgelaufen heißt
    // meist, der Kunde hat den Zahlungslink nicht abgeschlossen – die Bestellung bleibt offen
    if (status !== "failed") {
      await releaseRenewalPayment(tx, order);
      return null;
    }
    const outcome = await failRenewal(tx, tenantId, order, PAYMENT_FAILURE[status]!);
    return outcome === "failed" ? "cancelled" : null;
  }
  return null;
}

/** Nach abgebrochener Zahlung: die Positionen wieder in einen neuen Korb legen (soweit lieferbar) */
export async function restoreCart(
  tx: Tx,
  tenantId: string,
  shopId: string,
  orderId: string,
): Promise<string> {
  const cartId = await createCart(tx, tenantId, shopId);
  // Rabattcode (P2) wieder in den Korb – ob er noch gilt, zeigt der Korb
  const [order] = await tx
    .select({ discountCode: orders.discountCode })
    .from(orders)
    .where(eq(orders.id, orderId));
  if (order?.discountCode) await setCartDiscountCode(tx, cartId, order.discountCode);
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  for (const item of items) {
    // Einrichtungsgebühren haben keine Variante; Abo-Positionen kommen wieder ins selbe Abo
    if (!item.variantId || item.gift) continue;
    const plan = item.subscriptionTerms ? item.sellingPlanId : null;
    // Plan inzwischen gelöscht: nicht stillschweigend als Einmalkauf zurücklegen
    if (item.subscriptionTerms && !plan) continue;
    try {
      await addToCart(tx, tenantId, cartId, item.variantId, item.quantity, plan);
    } catch (error) {
      if (!(error instanceof CartError)) throw error;
    }
  }
  return cartId;
}

export async function getOrderByNumber(tx: Tx, number: number): Promise<Order | null> {
  const [row] = await tx.select().from(orders).where(eq(orders.number, number));
  return row ?? null;
}

export interface SalesReport {
  days: number;
  revenue: number;
  orders: number;
  averageOrder: number;
  /** Nachlass durch Rabattcodes auf die Waren (P2), im Umsatz schon abgezogen */
  discounts: number;
  previous: { revenue: number; orders: number };
  topProducts: { title: string; quantity: number; revenue: number }[];
}

/**
 * Umsatz der letzten `days` Tage (bezahlt oder versendet, nach Zahlungstag), Vergleich zum
 * gleich langen Zeitraum davor und die meistverkauften Artikel. Testbestellungen nur auf Wunsch.
 */
export async function salesReport(
  tx: Tx,
  days: number,
  options: { includeTest: boolean },
): Promise<SalesReport> {
  const test = options.includeTest ? sql`true` : sql`not ${orders.test}`;
  const paid = sql`${orders.status} in ('paid', 'shipped')`;
  const from = sql`now() - make_interval(days => ${days})`;
  const before = sql`now() - make_interval(days => ${days * 2})`;
  const [totals] = await tx
    .select({
      revenue: sql<number>`coalesce(sum(${orders.total}) filter (where ${orders.paidAt} >= ${from}), 0)::int`,
      discounts: sql<number>`coalesce(sum(${orders.discount}) filter (where ${orders.paidAt} >= ${from}), 0)::int`,
      orders: sql<number>`(count(*) filter (where ${orders.paidAt} >= ${from}))::int`,
      prevRevenue: sql<number>`coalesce(sum(${orders.total}) filter (where ${orders.paidAt} >= ${before} and ${orders.paidAt} < ${from}), 0)::int`,
      prevOrders: sql<number>`(count(*) filter (where ${orders.paidAt} >= ${before} and ${orders.paidAt} < ${from}))::int`,
    })
    .from(orders)
    .where(and(paid, test));
  const top = await tx
    .select({
      title: orderItems.title,
      quantity: sql<number>`sum(${orderItems.quantity})::int`,
      // Nach Rabattcode (P2): was der Artikel wirklich eingebracht hat
      revenue: sql<number>`sum(${orderItems.lineTotal} - ${orderItems.discount})::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(paid, test, sql`${orders.paidAt} >= ${from}`))
    .groupBy(orderItems.title)
    .orderBy(sql`sum(${orderItems.lineTotal} - ${orderItems.discount}) desc`)
    .limit(10);
  const revenue = totals?.revenue ?? 0;
  const count = totals?.orders ?? 0;
  return {
    days,
    revenue,
    orders: count,
    averageOrder: count ? Math.round(revenue / count) : 0,
    discounts: totals?.discounts ?? 0,
    previous: { revenue: totals?.prevRevenue ?? 0, orders: totals?.prevOrders ?? 0 },
    topProducts: top,
  };
}

/** Positionen je Bestellung als kurzer Text („2 × Tasche (M), 1 × Gutschein“) */
export async function getOrderItemsSummary(
  tx: Tx,
  orderIds: string[],
): Promise<Map<string, string>> {
  if (orderIds.length === 0) return new Map();
  const rows = await tx
    .select({
      orderId: orderItems.orderId,
      quantity: orderItems.quantity,
      title: orderItems.title,
      label: orderItems.label,
    })
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds))
    .orderBy(asc(orderItems.title));
  const result = new Map<string, string[]>();
  for (const r of rows) {
    const list = result.get(r.orderId) ?? [];
    list.push(`${r.quantity} × ${r.title}${r.label ? ` (${r.label})` : ""}`);
    result.set(r.orderId, list);
  }
  return new Map([...result].map(([id, list]) => [id, list.join(", ")]));
}
