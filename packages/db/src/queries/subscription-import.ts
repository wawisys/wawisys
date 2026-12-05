import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { variantLabel } from "../catalog-rules.js";
import {
  customers,
  products,
  shops,
  subscriptionContracts,
  subscriptionLines,
  variants,
  type Address,
} from "../schema/index.js";
import { isShippingCountry } from "../shipping-rules.js";
import {
  atBerlinDay,
  berlinDay,
  type IntervalUnit,
  type PlanTerms,
} from "../subscription-rules.js";
import { createCustomer } from "./customers.js";
import { syncMembers } from "./membership.js";
import {
  getSubscriptionSettings,
  plansForVariant,
  planTerms,
  type SellingPlan,
} from "./selling-plans.js";
import { recordSubscriptionEvent } from "./subscription-events.js";
import { SETUP_LINK_DAYS } from "./subscription-planning.js";
import { createPortalToken } from "./subscription-portal.js";
import { enqueueSubscriptionMail } from "./subscription-renewals.js";

/*
 * Abo-Umzug (Sprint S9, Schritt 4): Abos aus Seal, Recharge, Appstle oder Stripe (CSV, gelesen in
 * @wawisys/import) anlegen. Ein Probelauf zeigt dieselben Zahlen und Fehler wie der Import, ohne
 * etwas zu schreiben. Laufende Abos ohne Mollie-Mandat starten im Rechnungsmodus; der Kunde bekommt
 * einen Link, um seine Zahlungsart zu hinterlegen (wie beim Abo von Hand).
 */

export const MAX_IMPORT_SUBSCRIPTIONS = 5000;

export interface SubscriptionImportLine {
  sku: string | null;
  /** Artikeltitel – nur für Artikel mit genau einer Variante */
  product: string | null;
  quantity: number;
  /** Preis je Stück in Cent, den der Kunde bisher zahlt; null = Plan in wawisys */
  price: number | null;
}

export interface SubscriptionImportItem {
  /** Herkunft, z. B. „seal:123“ */
  ref: string;
  /** Zeile in der Datei (für Fehlermeldungen) */
  row: number;
  email: string;
  status: "active" | "paused";
  /** Aus der Datei; fehlt die Adresse, gilt die des Kunden in wawisys */
  address: Partial<Address>;
  /** Nächste Lieferung „JJJJ-MM-TT“ */
  nextDay: string | null;
  startedAt: Date | null;
  intervalUnit: IntervalUnit;
  intervalCount: number;
  lines: SubscriptionImportLine[];
  mollie: { customerId: string; mandateId: string } | null;
}

export interface ImportProblem {
  row: number;
  message: string;
}

export interface SubscriptionImportResult {
  /** Angelegt bzw. im Probelauf: würden angelegt */
  created: number;
  /** Schon bei einem früheren Import übernommen */
  existing: number;
  /** Davon mit Mollie-Mandat (Abbuchung ab der nächsten Lieferung) */
  withMandate: number;
  /** Abos, deren Kunde einen Link zum Hinterlegen der Zahlungsart bekommt (bzw. bekäme) */
  linkMails: number;
  problems: ImportProblem[];
}

/** 9 Uhr Berliner Zeit, wie bei Terminen im Admin */
const NINE = new Date("2026-01-01T08:00:00Z");

interface Ready {
  item: SubscriptionImportItem;
  customerId: string | null;
  address: Address;
  nextAt: Date | null;
  planId: string | null;
  terms: PlanTerms;
  lines: {
    variantId: string;
    sku: string;
    title: string;
    label: string;
    quantity: number;
    basePrice: number;
  }[];
}

/** Ohne passenden Plan: benannt nach dem ersten Artikel, ohne Rabatt */
function fallbackTerms(lines: Ready["lines"], unit: IntervalUnit, count: number): PlanTerms {
  return {
    name: lines.length > 1 ? `${lines[0]!.title} + ${lines.length - 1} weitere` : lines[0]!.title,
    intervalUnit: unit,
    intervalCount: count,
    discount: { type: "none" },
    discountSteps: [],
    minDeliveries: null,
    maxDeliveries: null,
    setupFee: 0,
    minOrderValue: null,
    shipping: "normal",
  };
}

/**
 * Abos prüfen und – ohne `dryRun` – anlegen. Fehlerhafte Abos werden übersprungen und gemeldet;
 * die übrigen ziehen um. Schon importierte (gleiche Herkunft) bleiben, wie sie sind.
 */
export async function importSubscriptions(
  tx: Tx,
  tenantId: string,
  items: SubscriptionImportItem[],
  options: { dryRun: boolean; userId: string; notify: boolean; now?: Date },
): Promise<SubscriptionImportResult> {
  const now = options.now ?? new Date();
  const result: SubscriptionImportResult = {
    created: 0,
    existing: 0,
    withMandate: 0,
    linkMails: 0,
    problems: [],
  };
  if (items.length > MAX_IMPORT_SUBSCRIPTIONS) {
    result.problems.push({
      row: 0,
      message: `Höchstens ${MAX_IMPORT_SUBSCRIPTIONS.toLocaleString("de-DE")} Abos pro Import.`,
    });
    return result;
  }
  const [shop] = await tx.select({ id: shops.id }).from(shops).limit(1);
  if (!shop) {
    result.problems.push({ row: 0, message: "Bitte zuerst einen Shop anlegen." });
    return result;
  }
  if (!(await getSubscriptionSettings(tx)).enabled) {
    result.problems.push({
      row: 0,
      message: "Abos sind ausgeschaltet – bitte erst unter Einstellungen → Abos einschalten.",
    });
    return result;
  }
  if (items.length === 0) return result;

  const refs = items.map((i) => i.ref);
  const existing = new Set(
    (
      await tx
        .select({ ref: subscriptionContracts.importRef })
        .from(subscriptionContracts)
        .where(
          and(
            isNotNull(subscriptionContracts.importRef),
            inArray(subscriptionContracts.importRef, refs),
          ),
        )
    ).map((r) => r.ref),
  );

  const skus = [...new Set(items.flatMap((i) => i.lines.flatMap((l) => (l.sku ? [l.sku] : []))))];
  const variantRows = await tx
    .select({
      id: variants.id,
      sku: variants.sku,
      price: variants.priceGross,
      optionValues: variants.optionValues,
      productId: products.id,
      title: products.title,
      options: products.options,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(skus.length > 0 ? inArray(variants.sku, skus) : sql`false`);
  const bySku = new Map(variantRows.map((v) => [v.sku, v]));

  const titles = [
    ...new Set(
      items.flatMap((i) => i.lines.flatMap((l) => (!l.sku && l.product ? [l.product] : []))),
    ),
  ];
  const byTitle = new Map<string, (typeof variantRows)[number]>();
  if (titles.length > 0) {
    const rows = await tx
      .select({
        id: variants.id,
        sku: variants.sku,
        price: variants.priceGross,
        optionValues: variants.optionValues,
        productId: products.id,
        title: products.title,
        options: products.options,
        count: sql<number>`count(*) over (partition by ${products.id})`.mapWith(Number),
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(
        inArray(
          sql`lower(${products.title})`,
          titles.map((t) => t.toLowerCase()),
        ),
      );
    for (const row of rows) if (row.count === 1) byTitle.set(row.title.toLowerCase(), row);
  }

  // Pläne je Variante wie in der Kasse (Zuordnung zu Artikel, Variante oder Kategorie)
  const variantPlans = new Map<string, SellingPlan[]>();
  const plansFor = async (variantId: string) => {
    if (!variantPlans.has(variantId))
      variantPlans.set(variantId, await plansForVariant(tx, variantId));
    return variantPlans.get(variantId)!;
  };

  const emails = [...new Set(items.map((i) => i.email))];
  const customerRows = await tx
    .select({
      id: customers.id,
      email: customers.email,
      firstName: customers.firstName,
      lastName: customers.lastName,
      shipping: customers.shippingAddress,
      billing: customers.billingAddress,
    })
    .from(customers)
    .where(inArray(customers.email, emails));
  const byEmail = new Map(customerRows.map((c) => [c.email, c]));

  const today = berlinDay(now);
  const ready: Ready[] = [];
  for (const item of items) {
    if (existing.has(item.ref)) {
      result.existing++;
      continue;
    }
    const problem = (message: string) => result.problems.push({ row: item.row, message });
    const customer = byEmail.get(item.email);

    // Adresse aus der Datei, sonst die des Kunden in wawisys
    const a = item.address;
    const known = customer?.shipping ?? customer?.billing ?? null;
    const name =
      a.name?.trim() ||
      [customer?.firstName, customer?.lastName].filter(Boolean).join(" ").trim() ||
      known?.name ||
      "";
    const address: Address | null =
      a.street && a.postalCode && a.city
        ? {
            name,
            ...(a.company ? { company: a.company } : {}),
            street: a.street,
            ...(a.street2 ? { street2: a.street2 } : {}),
            postalCode: a.postalCode,
            city: a.city,
            country: a.country || "DE",
          }
        : known
          ? { ...known, name: name || known.name }
          : null;
    if (!address) {
      problem(`Abo für ${item.email}: Lieferadresse fehlt (auch beim Kunden in wawisys).`);
      continue;
    }
    if (!address.name) {
      problem(`Abo für ${item.email}: Name fehlt.`);
      continue;
    }
    if (!isShippingCountry(address.country)) {
      problem(`Abo für ${item.email}: In das Land „${address.country}“ liefert wawisys nicht.`);
      continue;
    }

    let nextAt: Date | null = null;
    if (item.nextDay) {
      if (item.nextDay < today) {
        problem(
          `Abo für ${item.email}: Die nächste Lieferung (${item.nextDay}) liegt in der Vergangenheit – bitte einen aktuellen Export verwenden.`,
        );
        continue;
      }
      const day = atBerlinDay(item.nextDay, NINE);
      if (!day) {
        problem(`Abo für ${item.email}: Datum der nächsten Lieferung ist ungültig.`);
        continue;
      }
      nextAt = new Date(Math.max(day.getTime(), now.getTime()));
    } else if (item.status === "active") {
      problem(`Abo für ${item.email}: Datum der nächsten Lieferung fehlt.`);
      continue;
    }

    const lines: Ready["lines"] = [];
    for (const line of item.lines) {
      const variant = line.sku
        ? bySku.get(line.sku)
        : line.product
          ? byTitle.get(line.product.toLowerCase())
          : undefined;
      if (!variant) {
        problem(
          line.sku
            ? `Abo für ${item.email}: Die SKU „${line.sku}“ gibt es in wawisys nicht.`
            : `Abo für ${item.email}: Den Artikel „${line.product ?? ""}“ gibt es in wawisys nicht (oder er hat Varianten – dann bitte die SKU-Spalte zuordnen).`,
        );
        break;
      }
      if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 999) {
        problem(`Abo für ${item.email}: Menge ${line.quantity} – erlaubt sind 1 bis 999.`);
        break;
      }
      lines.push({
        variantId: variant.id,
        sku: variant.sku,
        title: variant.title,
        label: variantLabel(variant.optionValues, variant.options),
        quantity: line.quantity,
        basePrice: line.price ?? variant.price,
      });
    }
    if (lines.length !== item.lines.length) continue;

    // Plan des ersten Artikels mit gleichem Intervall übernehmen (ohne feste Termine und Prepaid –
    // dafür fehlen die Angaben). Probezeit und Einrichtungsgebühr gelten nur für neue Kunden; mit
    // Preis aus der Datei auch kein weiterer Rabatt – der Kunde zahlt weiter, was er bisher zahlte
    const plan = (await plansFor(lines[0]!.variantId)).find(
      (p) =>
        p.active &&
        p.intervalUnit === item.intervalUnit &&
        p.intervalCount === item.intervalCount &&
        !p.fixed &&
        !p.prepaid,
    );
    const priced = item.lines.some((l) => l.price !== null);
    const terms: PlanTerms = plan
      ? {
          ...planTerms(plan),
          trial: null,
          setupFee: 0,
          ...(priced ? { discount: { type: "none" }, discountSteps: [], multiDiscount: null } : {}),
        }
      : fallbackTerms(lines, item.intervalUnit, item.intervalCount);

    ready.push({
      item,
      customerId: customer?.id ?? null,
      address,
      nextAt,
      planId: plan?.id ?? null,
      terms,
      lines,
    });
  }

  result.created = ready.length;
  result.withMandate = ready.filter((r) => r.item.mollie).length;
  result.linkMails = options.notify ? ready.filter((r) => !r.item.mollie).length : 0;
  if (options.dryRun || ready.length === 0) return result;

  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`subscription_number:${tenantId}`}))`,
  );
  const [max] = await tx
    .select({ n: sql<number | null>`max(${subscriptionContracts.number})` })
    .from(subscriptionContracts);
  let number = max?.n ?? 0;
  const created = new Map<string, string>();
  for (const r of ready) {
    const { item } = r;
    let customerId = r.customerId ?? created.get(item.email) ?? null;
    if (!customerId) {
      const parts = r.address.name.trim().split(/\s+/);
      customerId = (
        await createCustomer(tx, tenantId, {
          email: item.email,
          firstName: parts.length > 1 ? parts.slice(0, -1).join(" ") : "",
          lastName: parts.at(-1) ?? "",
          company: r.address.company ?? null,
          phone: null,
          billingAddress: r.address,
          shippingAddress: null,
          note: "",
        })
      ).id;
      created.set(item.email, customerId);
    }
    const paused = item.status === "paused";
    const [contract] = await tx
      .insert(subscriptionContracts)
      .values({
        tenantId,
        shopId: shop.id,
        number: ++number,
        customerId,
        email: item.email,
        status: item.status,
        sellingPlanId: r.planId,
        terms: r.terms,
        paymentMode: item.mollie ? "charge" : "invoice",
        mollieCustomerId: item.mollie?.customerId ?? null,
        mollieMandateId: item.mollie?.mandateId ?? null,
        shippingAddress: r.address,
        billingAddress: r.address,
        startedAt: item.startedAt && item.startedAt < now ? item.startedAt : now,
        nextAt: r.nextAt,
        pausedUntil: paused ? r.nextAt : null,
        // Takt ab der nächsten Lieferung, nicht ab dem ursprünglichen Abschluss
        scheduleAnchor: r.nextAt,
        anchorCycle: r.nextAt ? 1 : null,
        deliveries: 0,
        importRef: item.ref,
      })
      .returning({ id: subscriptionContracts.id });
    await tx
      .insert(subscriptionLines)
      .values(
        r.lines.map((l, position) => ({ tenantId, contractId: contract!.id, ...l, position })),
      );
    await recordSubscriptionEvent(tx, {
      tenantId,
      contractId: contract!.id,
      type: "created",
      actor: "merchant",
      userId: options.userId,
      details: {
        via: "Umzug",
        ref: item.ref,
        paymentMode: item.mollie ? "charge" : "invoice",
      },
    });
    if (options.notify) {
      // Ohne Mandat: Link zum Hinterlegen der Zahlungsart, 7 Tage gültig
      const token = item.mollie
        ? undefined
        : await createPortalToken(tx, tenantId, item.email, SETUP_LINK_DAYS * 24 * 60, now);
      await enqueueSubscriptionMail(tx, tenantId, {
        template: "subscription_migrated",
        contractId: contract!.id,
        ...(token ? { token } : {}),
      });
    }
  }
  if (ready.some((r) => r.terms.membership))
    await syncMembers(tx, tenantId, now, [...new Set(ready.map((r) => r.item.email))]);
  return result;
}
