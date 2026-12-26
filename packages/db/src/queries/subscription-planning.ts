import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  customers,
  jobs,
  orders,
  products,
  sellingPlans,
  shops,
  subscriptionContracts,
  subscriptionCycles,
  subscriptionLines,
  subscriptionOneTimeItems,
  variants,
  type Address,
} from "../schema/index.js";
import { variantLabel } from "../catalog-rules.js";
import { berlinDay, initialSchedule } from "../subscription-rules.js";
import { createCustomer } from "./customers.js";
import { cancelOrder } from "./orders.js";
import { plansForVariant, planTerms } from "./selling-plans.js";
import { stockForVariants } from "./stock.js";
import type { SubscriptionContract } from "./subscription-contracts.js";
import { createPortalToken, PortalError } from "./subscription-portal.js";
import { cycleDate, enqueueSubscriptionMail, renewalQuote } from "./subscription-renewals.js";
import { recordSubscriptionEvent } from "./subscription-events.js";

/*
 * Abos im Admin, Teil 2b (Sprint S5): Abo von Hand anlegen, Vorausschau der Lieferungen für
 * Zahlungskalender und Bestandsprognose. Alle Funktionen erwarten withTenant.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Link „Zahlungsart hinterlegen“ in der Mail zu einem von Hand angelegten Abo: 7 Tage gültig */
export const SETUP_LINK_DAYS = 7;

export interface ManualSubscriptionInput {
  email: string;
  address: Address;
  variantId: string;
  quantity: number;
  planId: string;
  /** Erste Lieferung */
  start: Date;
  /** invoice = Rechnung je Lieferung; link = Kunde hinterlegt per Link seine Zahlungsart */
  payment: "invoice" | "link";
}

/**
 * Abo von Hand anlegen (z. B. telefonisch vereinbart). Es startet im Rechnungsmodus; die erste
 * Lieferung legt der Planer am Starttermin an. Mit „link“ bekommt der Kunde eine Mail mit einem
 * 7 Tage gültigen Anmeldelink, über den er seine Zahlungsart hinterlegt – danach wird abgebucht.
 */
export async function createManualSubscription(
  tx: Tx,
  tenantId: string,
  input: ManualSubscriptionInput,
  userId: string,
  now = new Date(),
): Promise<SubscriptionContract> {
  const email = input.email.trim().toLowerCase();
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 99) {
    throw new PortalError("Bitte eine Menge zwischen 1 und 99 angeben.");
  }
  if (input.start.getTime() < now.getTime() - 60 * 60 * 1000) {
    throw new PortalError("Die erste Lieferung darf nicht in der Vergangenheit liegen.");
  }
  const plan = (await plansForVariant(tx, input.variantId)).find((p) => p.id === input.planId);
  if (!plan) {
    throw new PortalError(
      "Dieser Plan gilt nicht für den Artikel (oder Abos sind unter Einstellungen → Abos aus).",
    );
  }
  const [row] = await tx
    .select({ variant: variants, title: products.title, options: products.options })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.id, input.variantId));
  if (!row) throw new PortalError("Artikel nicht gefunden.");
  const [shop] = await tx.select({ id: shops.id }).from(shops).limit(1);
  if (!shop) throw new PortalError("Kein Shop vorhanden.");

  const [existing] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.email, email));
  const nameParts = input.address.name.trim().split(/\s+/);
  const customerId =
    existing?.id ??
    (
      await createCustomer(tx, tenantId, {
        email,
        firstName: nameParts.length > 1 ? nameParts.slice(0, -1).join(" ") : "",
        lastName: nameParts.at(-1) ?? "",
        company: input.address.company ?? null,
        phone: null,
        billingAddress: input.address,
        shippingAddress: null,
        note: "",
      })
    ).id;

  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`subscription_number:${tenantId}`}))`,
  );
  const [max] = await tx
    .select({ n: sql<number | null>`max(${subscriptionContracts.number})` })
    .from(subscriptionContracts);
  const [contract] = await tx
    .insert(subscriptionContracts)
    .values({
      tenantId,
      shopId: shop.id,
      number: (max?.n ?? 0) + 1,
      customerId,
      email,
      status: "active",
      sellingPlanId: plan.id,
      terms: planTerms(plan),
      paymentMode: "invoice",
      shippingAddress: input.address,
      billingAddress: input.address,
      startedAt: input.start,
      // Feste Termine: erste Lieferung zum nächsten Termin; Probezeit: Takt ab Lieferung 2
      nextAt: initialSchedule(planTerms(plan), input.start).first,
      scheduleAnchor: initialSchedule(planTerms(plan), input.start).scheduleAnchor,
      anchorCycle: initialSchedule(planTerms(plan), input.start).anchorCycle,
      deliveries: 0,
    })
    .returning();
  await tx.insert(subscriptionLines).values({
    tenantId,
    contractId: contract!.id,
    variantId: row.variant.id,
    sku: row.variant.sku,
    title: row.title,
    label: variantLabel(row.variant.optionValues, row.options),
    quantity: input.quantity,
    basePrice: row.variant.priceGross,
  });
  await recordSubscriptionEvent(tx, {
    tenantId,
    contractId: contract!.id,
    type: "created",
    actor: "merchant",
    userId,
    details: { via: "Admin", payment: input.payment },
  });
  const token =
    input.payment === "link"
      ? await createPortalToken(tx, tenantId, email, SETUP_LINK_DAYS * 24 * 60, now)
      : null;
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_welcome",
    contractId: contract!.id,
    ...(token ? { token } : {}),
  });
  return contract!;
}

export interface ProjectedDelivery {
  contract: SubscriptionContract;
  cycle: number;
  date: Date;
  /** Betrag laut heutigem Stand (Staffel je Lieferung); null ohne Versand ins Land */
  total: number | null;
}

/**
 * Lieferungen laufender Abos bis `until`, vorausgerechnet im Takt (Pause bis zum Datum
 * berücksichtigt). Schon bestellte Lieferungen sind nicht dabei – die stehen in den Zyklen.
 */
export async function projectDeliveries(
  tx: Tx,
  until: Date,
  limit = 2000,
): Promise<ProjectedDelivery[]> {
  const contracts = await tx
    .select()
    .from(subscriptionContracts)
    .where(
      and(
        inArray(subscriptionContracts.status, ["active", "cancelled", "paused"]),
        lte(subscriptionContracts.nextAt, until),
      ),
    )
    .orderBy(asc(subscriptionContracts.nextAt))
    .limit(500);
  const result: ProjectedDelivery[] = [];
  for (const contract of contracts) {
    // Pause auf Widerruf: keine Lieferung absehbar
    if (contract.status === "paused" && !contract.pausedUntil) continue;
    const cycles = await tx
      .select()
      .from(subscriptionCycles)
      .where(eq(subscriptionCycles.contractId, contract.id));
    const open = cycles.find((c) => c.status === "scheduled");
    let cycle = open ? open.cycle : Math.max(0, ...cycles.map((c) => c.cycle)) + 1;
    let date = contract.nextAt!;
    let delivery = contract.deliveries + 1;
    // Bestellte Lieferung zählt nicht zur Vorausschau
    if (open?.orderId) {
      cycle++;
      delivery++;
      date = cycleDate(contract, cycle);
    }
    while (date <= until && result.length < limit) {
      if (contract.endsAfterDelivery !== null && delivery > contract.endsAfterDelivery) break;
      if (contract.terms.maxDeliveries !== null && delivery > contract.terms.maxDeliveries) break;
      const quote = await renewalQuote(tx, { ...contract, nextAt: date }, delivery);
      result.push({ contract, cycle, date, total: quote.total });
      cycle++;
      delivery++;
      date = cycleDate(contract, cycle);
    }
  }
  return result.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export interface CalendarEntry {
  contractId: string;
  number: number;
  name: string;
  amount: number | null;
  kind: "planned" | "open" | "paid" | "failed" | "skipped";
}

/** Zahlungskalender: je Berliner Tag die Abbuchungen bzw. Rechnungen mit Summe */
export async function paymentCalendar(
  tx: Tx,
  from: Date,
  to: Date,
): Promise<{ day: string; entries: CalendarEntry[]; sum: number }[]> {
  const cycles = await tx
    .select({
      cycle: subscriptionCycles,
      contract: subscriptionContracts,
      total: orders.total,
    })
    .from(subscriptionCycles)
    .innerJoin(subscriptionContracts, eq(subscriptionContracts.id, subscriptionCycles.contractId))
    .leftJoin(orders, eq(orders.id, subscriptionCycles.orderId))
    .where(and(gte(subscriptionCycles.dueAt, from), lte(subscriptionCycles.dueAt, to)));
  const entries: (CalendarEntry & { date: Date })[] = cycles
    // Geplant ohne Bestellung kommt aus der Vorausschau (mit Betrag)
    .filter((c) => !(c.cycle.status === "scheduled" && !c.cycle.orderId))
    .map((c) => ({
      date: c.cycle.dueAt,
      contractId: c.contract.id,
      number: c.contract.number,
      name: c.contract.billingAddress.name,
      amount: c.total,
      kind: c.cycle.status === "scheduled" ? "open" : c.cycle.status,
    }));
  for (const p of await projectDeliveries(tx, to)) {
    if (p.date < from) continue;
    entries.push({
      date: p.date,
      contractId: p.contract.id,
      number: p.contract.number,
      name: p.contract.billingAddress.name,
      amount: p.total,
      kind: "planned",
    });
  }
  const byDay = new Map<string, CalendarEntry[]>();
  for (const { date, ...entry } of entries.sort((a, b) => a.date.getTime() - b.date.getTime())) {
    const key = berlinDay(date);
    byDay.set(key, [...(byDay.get(key) ?? []), entry]);
  }
  return [...byDay.entries()].map(([day, list]) => ({
    day,
    entries: list,
    // Summe dessen, was hereinkommt oder erwartet wird – ausgefallene zählen nicht
    sum: list
      .filter((e) => e.kind !== "skipped" && e.kind !== "failed")
      .reduce((s, e) => s + (e.amount ?? 0), 0),
  }));
}

export interface ForecastRow {
  variantId: string;
  title: string;
  sku: string;
  needed: number;
  stock: number;
  deliveries: number;
}

/**
 * Abo-Bedarf bis `until`: je vorausgerechneter Lieferung die Mengen der Abo-Positionen (Datum der
 * Lieferung), vorgemerkte Einmal-Artikel mit der ersten. Für Bestandsprognose und
 * Bestellvorschlag (K3).
 */
export async function subscriptionNeeds(tx: Tx, until: Date) {
  const projected = await projectDeliveries(tx, until);
  const ids = [...new Set(projected.map((p) => p.contract.id))];
  const lines =
    ids.length > 0
      ? await tx.select().from(subscriptionLines).where(inArray(subscriptionLines.contractId, ids))
      : [];
  const extras =
    ids.length > 0
      ? await tx
          .select()
          .from(subscriptionOneTimeItems)
          .where(
            and(
              inArray(subscriptionOneTimeItems.contractId, ids),
              isNull(subscriptionOneTimeItems.orderId),
            ),
          )
      : [];
  const needs: { variantId: string; date: Date; quantity: number }[] = [];
  const firstOf = new Set<string>();
  for (const p of projected) {
    for (const l of lines.filter((l) => l.contractId === p.contract.id))
      if (l.variantId) needs.push({ variantId: l.variantId, date: p.date, quantity: l.quantity });
    // Einmal-Artikel kommen nur mit der ersten dieser Lieferungen
    if (!firstOf.has(p.contract.id)) {
      firstOf.add(p.contract.id);
      for (const e of extras.filter((e) => e.contractId === p.contract.id))
        if (e.variantId) needs.push({ variantId: e.variantId, date: p.date, quantity: e.quantity });
    }
  }
  return { projected, lines, needs };
}

/**
 * Bestandsprognose: Menge je Variante für alle vorausgerechneten Lieferungen der nächsten `days`
 * Tage (plus vorgemerkte Einmal-Artikel) gegen den heutigen Bestand. Dazu die Lieferungen von
 * morgen.
 */
export async function stockForecast(tx: Tx, days: number, now = new Date()) {
  const until = new Date(now.getTime() + days * DAY_MS);
  const { projected, lines, needs } = await subscriptionNeeds(tx, until);
  const need = new Map<string, { needed: number; deliveries: number }>();
  for (const n of needs) {
    const entry = need.get(n.variantId) ?? { needed: 0, deliveries: 0 };
    entry.needed += n.quantity;
    entry.deliveries++;
    need.set(n.variantId, entry);
  }
  const variantIds = [...need.keys()];
  const info =
    variantIds.length > 0
      ? await tx
          .select({ variant: variants, title: products.title, options: products.options })
          .from(variants)
          .innerJoin(products, eq(products.id, variants.productId))
          // Ohne Versand (S8, z. B. Mitgliedschaft) braucht kein Lager
          .where(and(inArray(variants.id, variantIds), eq(products.delivery, "ship")))
      : [];
  const stock = await stockForVariants(tx, variantIds);
  const rows: ForecastRow[] = info
    .map(({ variant, title, options }) => {
      const label = variantLabel(variant.optionValues, options);
      return {
        variantId: variant.id,
        title: label ? `${title} – ${label}` : title,
        sku: variant.sku,
        needed: need.get(variant.id)!.needed,
        deliveries: need.get(variant.id)!.deliveries,
        stock: stock.get(variant.id) ?? 0,
      };
    })
    .sort((a, b) => a.stock - a.needed - (b.stock - b.needed));
  const tomorrow = berlinDay(new Date(now.getTime() + DAY_MS));
  return {
    rows,
    tomorrow: projected
      .filter((p) => berlinDay(p.date) === tomorrow)
      .map((p) => ({
        contractId: p.contract.id,
        number: p.contract.number,
        name: p.contract.billingAddress.name,
        total: p.total,
        items: lines
          .filter((l) => l.contractId === p.contract.id)
          .map((l) => `${l.quantity} × ${l.title}`)
          .join(", "),
      })),
  };
}

/** Für das Formular „Abo anlegen“: Artikelvarianten mit den Plänen, die für sie gelten */
export async function manualSubscriptionOptions(tx: Tx) {
  const rows = await tx
    .select({ variant: variants, title: products.title, options: products.options })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(products.active, true))
    .orderBy(asc(products.title), asc(variants.position))
    .limit(500);
  const result: {
    variantId: string;
    label: string;
    price: number;
    plans: { id: string; name: string }[];
  }[] = [];
  for (const { variant, title, options } of rows) {
    const plans = await plansForVariant(tx, variant.id);
    if (plans.length === 0) continue;
    const label = variantLabel(variant.optionValues, options);
    result.push({
      variantId: variant.id,
      label: label ? `${title} – ${label}` : title,
      price: variant.priceGross,
      plans: plans.map((p) => ({ id: p.id, name: p.name })),
    });
  }
  const plans = await tx
    .select({ id: sellingPlans.id, name: sellingPlans.name })
    .from(sellingPlans);
  return { variants: result, plans };
}

/* ---- Demo-Abos zum Vorstellen (Sprint S5) ---- */

/** Erkennungszeichen der Demo-Abos: erfundene Adressen, die es nicht gibt (example.com) */
const DEMO_EMAIL = (n: number) => `demo-abo-${n}@example.com`;
const DEMO_PATTERN = "demo-abo-%@example.com";
const DEMO_NAMES = [
  "Anna",
  "Ben",
  "Clara",
  "David",
  "Ella",
  "Finn",
  "Greta",
  "Hannes",
  "Ida",
  "Jonas",
];
const DEMO_CITIES = [
  ["10115", "Berlin"],
  ["20095", "Hamburg"],
  ["80331", "München"],
  ["50667", "Köln"],
  ["04109", "Leipzig"],
] as const;

export async function countDemoSubscriptions(tx: Tx): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(subscriptionContracts)
    .where(sql`${subscriptionContracts.email} like ${DEMO_PATTERN}`);
  return row?.n ?? 0;
}

/**
 * Demo-Abos anlegen: auf die Artikel mit Abo-Plan, verschiedene Pläne, Mengen und Termine in den
 * nächsten 30 Tagen; jedes 10. pausiert, jedes 17. gekündigt. Nur im Entwurf (Testbestellungen)
 * und nur einmal. Die Begrüßungsmails entfallen; spätere Mails an die erfundenen Adressen
 * verschickt der Mailversand nicht (apps/admin/src/lib/mail-rules.ts).
 */
export async function createDemoSubscriptions(
  tx: Tx,
  tenantId: string,
  userId: string,
  count = 50,
  now = new Date(),
): Promise<number> {
  const [shop] = await tx.select({ status: shops.status }).from(shops).limit(1);
  if (shop?.status === "live") {
    throw new PortalError("Demo-Abos gibt es nur, solange der Shop im Entwurf ist.");
  }
  if ((await countDemoSubscriptions(tx)) > 0) {
    throw new PortalError("Es gibt schon Demo-Abos – erst entfernen, dann neu anlegen.");
  }
  const { variants: options } = await manualSubscriptionOptions(tx);
  if (options.length === 0) {
    throw new PortalError("Kein Artikel ist einem aktiven Abo-Plan zugeordnet.");
  }
  // Wiederholbar: gleiche Verteilung bei jedem Lauf
  let seed = 42;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const ids: string[] = [];
  for (let i = 1; i <= count; i++) {
    const option = pick(options);
    const [postalCode, city] = pick(DEMO_CITIES);
    const contract = await createManualSubscription(
      tx,
      tenantId,
      {
        email: DEMO_EMAIL(i),
        address: {
          name: `${pick(DEMO_NAMES)} Demo${i}`,
          street: `Musterweg ${i}`,
          postalCode,
          city,
          country: "DE",
        },
        variantId: option.variantId,
        planId: pick(option.plans).id,
        quantity: 1 + Math.floor(random() * 3),
        start: new Date(now.getTime() + (1 + Math.floor(random() * 30)) * DAY_MS),
        payment: "invoice",
      },
      userId,
      now,
    );
    ids.push(contract.id);
    if (i % 10 === 0) {
      await tx
        .update(subscriptionContracts)
        .set({ status: "paused", pausedUntil: null })
        .where(eq(subscriptionContracts.id, contract.id));
    }
    if (i % 17 === 0) {
      await tx
        .update(subscriptionContracts)
        .set({ status: "ended", nextAt: null, cancelledAt: now, cancelReason: "Demo" })
        .where(eq(subscriptionContracts.id, contract.id));
    }
  }
  // Keine Begrüßung an erfundene Adressen
  await tx.delete(jobs).where(
    and(
      eq(jobs.type, "mail"),
      eq(jobs.status, "queued"),
      sql`${jobs.payload}->>'contractId' in (${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    ),
  );
  return ids.length;
}

/**
 * Demo-Abos wieder entfernen: offene Test-Bestellungen stornieren (Bestand kommt per Gegenbuchung
 * zurück – Lagerjournal, Rechnungen und Widerrufe sind unveränderlich), Abos, offene Jobs und
 * Kunden löschen. Die stornierten Testbestellungen bleiben sichtbar. Verweigert, falls darunter
 * eine echte Bestellung wäre.
 */
export async function removeDemoSubscriptions(tx: Tx, tenantId: string): Promise<number> {
  const contracts = await tx
    .select({ id: subscriptionContracts.id })
    .from(subscriptionContracts)
    .where(sql`${subscriptionContracts.email} like ${DEMO_PATTERN}`);
  if (contracts.length === 0) return 0;
  const ids = contracts.map((c) => c.id);
  const demoOrders = await tx
    .select({ id: orders.id, test: orders.test, status: orders.status })
    .from(orders)
    .where(inArray(orders.subscriptionContractId, ids));
  if (demoOrders.some((o) => !o.test)) {
    throw new PortalError("Zu Demo-Abos gibt es echte Bestellungen – bitte von Hand prüfen.");
  }
  for (const order of demoOrders.filter((o) => o.status === "new" || o.status === "paid")) {
    await cancelOrder(tx, tenantId, order.id);
  }
  const inList = (list: string[]) =>
    sql.join(
      list.map((id) => sql`${id}`),
      sql`, `,
    );
  const orderIds = demoOrders.map((o) => o.id);
  await tx
    .delete(jobs)
    .where(
      and(
        eq(jobs.status, "queued"),
        sql`(${jobs.payload}->>'contractId' in (${inList(ids)})${
          orderIds.length > 0
            ? sql` or ${jobs.payload}->>'orderId' in (${inList(orderIds)})`
            : sql``
        })`,
      ),
    );
  await tx.delete(subscriptionContracts).where(inArray(subscriptionContracts.id, ids));
  await tx.delete(customers).where(sql`${customers.email} like ${DEMO_PATTERN}`);
  return ids.length;
}
