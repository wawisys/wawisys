import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { createCustomer, setCustomerInvoiceTerms } from "./queries/customers.js";
import {
  DUNNING_MAIL,
  DunningError,
  dunningLetter,
  dunningTenants,
  listDunningNotices,
  planDunning,
  sendDunningNotice,
} from "./queries/dunning.js";
import { createInvoice } from "./queries/invoices.js";
import {
  InvoicePaymentError,
  invoiceState,
  listInvoicePayments,
  recordInvoicePayment,
  removeInvoicePayment,
} from "./queries/invoice-payments.js";
import {
  getInvoiceSettings,
  invoiceCustomer,
  InvoiceSettingsError,
  listOpenItems,
  saveInvoiceSettings,
} from "./queries/invoicing.js";
import { markOrderPaid, OrderError, placeOrder, shipOrder } from "./queries/orders.js";
import { requestPortalLink } from "./queries/subscription-portal.js";
import { bookStock, stockForVariants } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { DEFAULT_INVOICE_SETTINGS } from "./dunning-rules.js";
import {
  companyProfiles,
  dunningNotices,
  invoicePayments,
  invoiceSettings,
  jobs,
  orders,
  shops,
  tenants,
  user,
} from "./schema/index.js";

/* Kauf auf Rechnung mit Mahnwesen (Phase O, Sprint O2). */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const app = createDb(
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
  { max: 4 },
);
const run = randomUUID().slice(0, 8);
const created: string[] = [];
const address = {
  name: "Erika Mustermann",
  company: "Muster KG",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};
const DAY = 24 * 60 * 60 * 1000;
const buyer = `einkauf-${run}@example.com`;
const on = { ...DEFAULT_INVOICE_SETTINGS, enabled: true };

beforeAll(async () => {
  await runMigrations(owner);
});

afterAll(async () => {
  if (created.length > 0)
    await owner.delete(tenants).where(
      sql`${tenants.id} in (${sql.join(
        created.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

async function setup() {
  const userId = randomUUID();
  const label = `rech-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  return inTenant(async (tx) => {
    const [shop] = await tx.select().from(shops);
    const id = await saveProduct(tx, tenant, {
      title: "Grillzange",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        { optionValues: {}, sku: `Z-${label}-${run}`, ean: null, priceGross: 1000, taxRate: 19 },
      ],
    });
    const variant = (await getProduct(tx, id))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: variant, quantity: 10, reason: "receipt" });
    await tx
      .update(companyProfiles)
      .set({
        legalName: "Grill GmbH",
        street: "Am Feuer 2",
        postalCode: "10115",
        city: "Berlin",
        taxNumber: "12/345/67890",
        iban: "DE89370400440532013000",
      })
      .where(eq(companyProfiles.tenantId, tenant));
    return { tenant, inTenant, shopId: shop!.id, variant };
  });
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Rechnungskunde mit Freigabe (Zahlungsziel 30 Tage, Limit in Cent) */
async function approve(s: Setup, creditLimit: number | null = null) {
  return s.inTenant(async (tx) => {
    await saveInvoiceSettings(tx, s.tenant, on);
    const customer = await createCustomer(tx, s.tenant, {
      email: buyer,
      firstName: "Erika",
      lastName: "Mustermann",
      company: "Muster KG",
      phone: null,
      billingAddress: address,
      shippingAddress: null,
      note: "",
    });
    await setCustomerInvoiceTerms(tx, customer.id, {
      invoiceAllowed: true,
      paymentTermDays: 30,
      creditLimit,
    });
    return customer.id;
  });
}

/** Bestellung über `qty` Zangen auf Rechnung (oder eine andere Zahlart) */
function order(
  s: Setup,
  options: { qty?: number; sessionEmail?: string | null; provider?: string } = {},
) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addToCart(tx, s.tenant, cartId, s.variant, options.qty ?? 2);
    return placeOrder(tx, {
      tenantId: s.tenant,
      shopId: s.shopId,
      cartId,
      email: buyer,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: options.provider ?? "invoice",
      note: "",
      test: false,
      smallBusiness: false,
      allowSubscriptions: false,
      sessionEmail: options.sessionEmail === undefined ? buyer : options.sessionEmail,
    });
  });
}

const row = (id: string) =>
  owner
    .select()
    .from(orders)
    .where(eq(orders.id, id))
    .then((r) => r[0]!);

const mailsOf = (id: string, template: string) =>
  owner
    .select({ payload: jobs.payload })
    .from(jobs)
    .where(sql`${jobs.payload}->>'orderId' = ${id} and ${jobs.payload}->>'template' = ${template}`)
    .then((r) => r.map((j) => j.payload));

describe("Kauf auf Rechnung", () => {
  it("nur angemeldet, mit Freigabe und eingeschalteter Zahlart", async () => {
    const s = await setup();
    // Zahlart aus: auch ein freigegebener Kunde kommt nicht durch
    await approve(s);
    await s.inTenant((tx) => saveInvoiceSettings(tx, s.tenant, { ...on, enabled: false }));
    await expect(order(s)).rejects.toThrow(/nicht freigeschaltet/);
    expect(await s.inTenant((tx) => invoiceCustomer(tx, buyer))).toBeNull();
    await s.inTenant((tx) => saveInvoiceSettings(tx, s.tenant, on));
    // Ohne Anmeldung oder mit anderer Adresse
    await expect(order(s, { sessionEmail: null })).rejects.toThrow(/melde dich/);
    await expect(order(s, { sessionEmail: `fremd-${run}@example.com` })).rejects.toThrow(
      OrderError,
    );
    // Gesperrt
    const customerId = (await s.inTenant((tx) => invoiceCustomer(tx, buyer)))!.id;
    await s.inTenant((tx) =>
      setCustomerInvoiceTerms(tx, customerId, {
        invoiceAllowed: false,
        paymentTermDays: null,
        creditLimit: null,
      }),
    );
    await expect(order(s)).rejects.toThrow(/nicht freigeschaltet/);
    // Nichts vom Lager genommen
    const stock = await s.inTenant((tx) => stockForVariants(tx, [s.variant]));
    expect(stock.get(s.variant)).toBe(10);
  });

  it("Anmeldelink auch ohne Abo, wenn freigegeben", async () => {
    const s = await setup();
    expect(await s.inTenant((tx) => requestPortalLink(tx, s.tenant, buyer))).toBe(false);
    await approve(s);
    expect(
      await s.inTenant((tx) => requestPortalLink(tx, s.tenant, buyer, new Date(), "/kasse")),
    ).toBe(true);
  });

  it("Kreditlimit zählt offene Rechnungen mit", async () => {
    const s = await setup();
    await approve(s);
    const first = await order(s);
    // Limit knapp über der ersten Bestellung: die zweite passt nicht mehr
    const customerId = (await s.inTenant((tx) => invoiceCustomer(tx, buyer)))!.id;
    await s.inTenant((tx) =>
      setCustomerInvoiceTerms(tx, customerId, {
        invoiceAllowed: true,
        paymentTermDays: 30,
        creditLimit: first.total + 100,
      }),
    );
    await expect(order(s, { qty: 1 })).rejects.toThrow(/Rahmen/);
    // Bezahlt: Rahmen wieder frei
    await s.inTenant((tx) => markOrderPaid(tx, s.tenant, first.id));
    await expect(order(s, { qty: 1 })).resolves.toMatchObject({ status: "paid" });
  });

  it("Ablauf: zu versenden, versendet mit Fälligkeit, Mahnstufen, Zahlung", async () => {
    const s = await setup();
    await approve(s);
    const placed = await order(s);
    expect(placed).toMatchObject({ status: "paid", paidAt: null, paymentTermDays: 30 });
    expect(await mailsOf(placed.id, "order_confirmation")).toHaveLength(1);
    expect((await s.inTenant((tx) => stockForVariants(tx, [s.variant]))).get(s.variant)).toBe(8);
    // Noch nicht versendet: kein offener Posten
    expect(await s.inTenant((tx) => listOpenItems(tx, { includeTest: true }))).toHaveLength(0);

    expect(
      await s.inTenant((tx) =>
        shipOrder(tx, s.tenant, placed.id, { carrier: "dhl", trackingNumber: null }),
      ),
    ).toBe("shipped");
    const shipped = await row(placed.id);
    expect(shipped.paymentDueAt!.getTime() - shipped.shippedAt!.getTime()).toBe(30 * DAY);
    const invoice = await s.inTenant((tx) => createInvoice(tx, s.tenant, placed.id));
    expect(invoice.data.payment).toMatchObject({ provider: "invoice", paidAt: null });
    expect(invoice.data.payment.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const open = await s.inTenant((tx) => listOpenItems(tx, { includeTest: true }));
    expect(open).toMatchObject([
      { id: placed.id, invoiceNumber: invoice.displayNumber, company: "Muster KG" },
    ]);

    // Ohne Automatik mahnt der Worker nicht
    const due = shipped.paymentDueAt!;
    const at = (days: number) => new Date(due.getTime() + days * DAY);
    expect(await dunningTenants(app, at(30))).not.toContain(s.tenant);
    expect(await s.inTenant((tx) => planDunning(tx, s.tenant, at(30)))).toBe(0);
    await s.inTenant((tx) => saveInvoiceSettings(tx, s.tenant, { ...on, autoDunning: true }));
    expect(await dunningTenants(app, at(6))).not.toContain(s.tenant);
    expect(await dunningTenants(app, at(7))).toContain(s.tenant);

    // Erinnerung (frei) am Tag 7, 1. Mahnung am Tag 17, letzte am Tag 27 – je 2,50 €
    expect(await s.inTenant((tx) => planDunning(tx, s.tenant, at(7)))).toBe(1);
    expect(await s.inTenant((tx) => planDunning(tx, s.tenant, at(8)))).toBe(0);
    expect(await s.inTenant((tx) => planDunning(tx, s.tenant, at(17)))).toBe(1);
    expect(await s.inTenant((tx) => planDunning(tx, s.tenant, at(27)))).toBe(1);
    expect(await s.inTenant((tx) => planDunning(tx, s.tenant, at(60)))).toBe(0);
    expect(await dunningTenants(app, at(60))).not.toContain(s.tenant);
    const notices = await s.inTenant((tx) => listDunningNotices(tx, placed.id));
    expect(notices.map((n) => [n.level, n.label, n.fee, n.fees, n.amount - placed.total])).toEqual([
      [1, "Zahlungserinnerung", 0, 0, 0],
      [2, "1. Mahnung", 250, 250, 250],
      [3, "Letzte Mahnung", 250, 500, 500],
    ]);
    expect(notices.every((n) => !n.manual)).toBe(true);
    expect(await mailsOf(placed.id, DUNNING_MAIL)).toEqual(
      notices.map((n) => ({ template: DUNNING_MAIL, orderId: placed.id, noticeId: n.id })),
    );
    expect(await row(placed.id)).toMatchObject({ dunningLevel: 3, dunningFees: 500 });
    await expect(s.inTenant((tx) => sendDunningNotice(tx, s.tenant, placed.id))).rejects.toThrow(
      /Alle Mahnstufen/,
    );

    // Das Mahnschreiben nennt die Rechnung und die früheren Gebühren
    const letter = await s.inTenant((tx) => dunningLetter(tx, notices[2]!.id, "Fallback"));
    expect(letter).toMatchObject({
      seller: { name: "Grill GmbH", iban: "DE89370400440532013000" },
      invoice: { number: invoice.displayNumber },
      earlier: [{ label: "1. Mahnung", fee: 250 }],
    });

    // Zahlung mit Datum: Status bleibt versendet, nichts mehr offen
    const paidOn = new Date(at(28).getTime());
    expect(await s.inTenant((tx) => markOrderPaid(tx, s.tenant, placed.id, paidOn))).toBe(true);
    expect(await row(placed.id)).toMatchObject({ status: "shipped", paidAt: paidOn });
    expect(await s.inTenant((tx) => markOrderPaid(tx, s.tenant, placed.id))).toBe(false);
    expect(await s.inTenant((tx) => listOpenItems(tx, { includeTest: true }))).toHaveLength(0);
    await expect(s.inTenant((tx) => sendDunningNotice(tx, s.tenant, placed.id))).rejects.toThrow(
      DunningError,
    );
  });

  it("Mahnung von Hand: nächste Stufe, verschiebt die Automatik", async () => {
    const s = await setup();
    await approve(s);
    const placed = await order(s);
    await expect(s.inTenant((tx) => sendDunningNotice(tx, s.tenant, placed.id))).rejects.toThrow(
      /versendeten/,
    );
    await s.inTenant((tx) =>
      shipOrder(tx, s.tenant, placed.id, { carrier: null, trackingNumber: null }),
    );
    await s.inTenant((tx) => saveInvoiceSettings(tx, s.tenant, { ...on, autoDunning: true }));
    const due = (await row(placed.id)).paymentDueAt!;
    const at = (days: number) => new Date(due.getTime() + days * DAY);
    const manual = await s.inTenant((tx) => sendDunningNotice(tx, s.tenant, placed.id, at(2)));
    expect(manual).toMatchObject({ level: 1, manual: true, fee: 0 });
    // Tag 7 wäre die Erinnerung – schon raus; die 1. Mahnung erst 10 Tage nach Tag 2
    expect(await s.inTenant((tx) => planDunning(tx, s.tenant, at(7)))).toBe(0);
    expect(await s.inTenant((tx) => planDunning(tx, s.tenant, at(12)))).toBe(1);
  });

  it("Andere Zahlarten und Stornos zählen nicht als offene Posten; RLS", async () => {
    const s = await setup();
    await approve(s);
    const prepaid = await order(s, { provider: "prepayment", sessionEmail: null });
    expect(prepaid).toMatchObject({ status: "new", paymentTermDays: null });
    await s.inTenant((tx) => markOrderPaid(tx, s.tenant, prepaid.id));
    await s.inTenant((tx) =>
      shipOrder(tx, s.tenant, prepaid.id, { carrier: null, trackingNumber: null }),
    );
    expect((await row(prepaid.id)).paymentDueAt).toBeNull();
    expect(await s.inTenant((tx) => listOpenItems(tx, { includeTest: true }))).toHaveLength(0);

    await expect(
      s.inTenant((tx) => saveInvoiceSettings(tx, s.tenant, { ...on, fee: 5000 })),
    ).rejects.toThrow(InvoiceSettingsError);
    const placed = await order(s);
    await s.inTenant((tx) =>
      shipOrder(tx, s.tenant, placed.id, { carrier: null, trackingNumber: null }),
    );
    await s.inTenant((tx) => sendDunningNotice(tx, s.tenant, placed.id));
    // Fremde Firma sieht weder Einstellungen noch Mahnungen
    const other = await setup();
    await other.inTenant(async (tx) => {
      expect(await tx.select().from(invoiceSettings)).toHaveLength(0);
      expect(await tx.select().from(dunningNotices)).toHaveLength(0);
      expect((await getInvoiceSettings(tx)).enabled).toBe(false);
    });
  });
});

describe("Teilzahlungen und Verzugszinsen (O3)", () => {
  it("Teilzahlung, Zinsen ab der Erinnerung, Mahnung mit Rest, Rest bezahlt, Rücknahme", async () => {
    const s = await setup();
    await approve(s);
    const placed = await order(s);
    await s.inTenant((tx) =>
      shipOrder(tx, s.tenant, placed.id, { carrier: "dhl", trackingNumber: null }),
    );
    // Basiszins 1 % + 9 Punkte (Rechnung an eine Firma) = 10 % im Jahr
    await s.inTenant((tx) =>
      saveInvoiceSettings(tx, s.tenant, { ...on, interestEnabled: true, baseRate: 100 }),
    );
    const due = (await row(placed.id)).paymentDueAt!;
    const at = (days: number) => new Date(due.getTime() + days * DAY);
    const total = placed.total;

    // Erinnerung am Tag 7 → Zinsen ab Tag 8; 10 € am Tag 8 noch ohne Zinsen
    await s.inTenant((tx) => sendDunningNotice(tx, s.tenant, placed.id, at(7)));
    const first = await s.inTenant((tx) =>
      recordInvoicePayment(tx, s.tenant, placed.id, { amount: 1000, paidAt: at(8), userId: null }),
    );
    expect(first).toEqual({ open: total - 1000, settled: false });
    expect(await row(placed.id)).toMatchObject({ paidAmount: 1000, paidAt: null });
    await expect(
      s.inTenant((tx) =>
        recordInvoicePayment(tx, s.tenant, placed.id, {
          amount: total,
          paidAt: at(8),
          userId: null,
        }),
      ),
    ).rejects.toThrow(/mehr geht nicht/);
    await expect(
      s.inTenant((tx) =>
        recordInvoicePayment(tx, s.tenant, placed.id, { amount: 0, paidAt: at(8), userId: null }),
      ),
    ).rejects.toBeInstanceOf(InvoicePaymentError);

    // 73 Tage später: 10 % × 0,2 Jahre auf den Rest
    const interest = Math.round((total - 1000) * 0.02);
    const state = await s.inTenant((tx) => invoiceState(tx, placed.id, at(81)));
    expect(state).toMatchObject({ rate: 10, interest, open: total - 1000 + interest, paid: 1000 });
    expect(state!.interestFrom).toEqual(at(8));

    // 1. Mahnung nennt Teilzahlung, Zinsen und Gebühr
    const notice = await s.inTenant((tx) => sendDunningNotice(tx, s.tenant, placed.id, at(81)));
    expect(notice).toMatchObject({
      level: 2,
      fee: 250,
      paid: 1000,
      interest,
      amount: total - 1000 + interest + 250,
    });
    const letter = await s.inTenant((tx) => dunningLetter(tx, notice.id, "Fallback"));
    expect(letter!.interest).toEqual({ rate: 10, from: at(8) });
    // Offene Posten und Kreditrahmen ohne die Teilzahlung
    const [item] = await s.inTenant((tx) => listOpenItems(tx, { includeTest: true }));
    expect(item).toMatchObject({ paidAmount: 1000, dunningFees: 250 });
    expect((await s.inTenant((tx) => invoiceCustomer(tx, buyer)))!.open).toBe(total - 1000 + 250);

    // Rest am selben Tag → bezahlt
    const rest = await s.inTenant((tx) =>
      recordInvoicePayment(tx, s.tenant, placed.id, {
        amount: notice.amount,
        paidAt: at(81),
        userId: null,
      }),
    );
    expect(rest).toEqual({ open: 0, settled: true });
    expect(await row(placed.id)).toMatchObject({ status: "shipped", paidAt: at(81) });
    expect(await s.inTenant((tx) => listOpenItems(tx, { includeTest: true }))).toHaveLength(0);
    const payments = await s.inTenant((tx) => listInvoicePayments(tx, placed.id));
    expect(payments.map((p) => p.amount)).toEqual([1000, notice.amount]);

    // Fehlbuchung zurücknehmen → wieder offen
    expect(await s.inTenant((tx) => removeInvoicePayment(tx, payments[1]!.id))).toEqual({
      orderId: placed.id,
      reopened: true,
    });
    expect(await row(placed.id)).toMatchObject({ paidAt: null, paidAmount: 1000 });

    // Andere Firma sieht die Zahlungen nicht; ändern darf die App sie nicht
    const other = await setup();
    expect(await other.inTenant((tx) => tx.select().from(invoicePayments))).toEqual([]);
    await expect(
      s.inTenant((tx) => tx.update(invoicePayments).set({ amount: 1 })),
    ).rejects.toThrow();
  });

  it("ohne Zinsen: Teilbeträge bis zur vollen Zahlung", async () => {
    const s = await setup();
    await approve(s);
    const placed = await order(s);
    await s.inTenant((tx) =>
      shipOrder(tx, s.tenant, placed.id, { carrier: "dhl", trackingNumber: null }),
    );
    const now = new Date();
    const half = Math.floor(placed.total / 2);
    await s.inTenant((tx) =>
      recordInvoicePayment(tx, s.tenant, placed.id, { amount: half, paidAt: now, userId: null }),
    );
    expect((await s.inTenant((tx) => invoiceState(tx, placed.id, now)))!).toMatchObject({
      rate: null,
      interest: 0,
      open: placed.total - half,
    });
    expect(
      await s.inTenant((tx) =>
        recordInvoicePayment(tx, s.tenant, placed.id, {
          amount: placed.total - half,
          paidAt: now,
          userId: null,
        }),
      ),
    ).toEqual({ open: 0, settled: true });
    await expect(
      s.inTenant((tx) =>
        recordInvoicePayment(tx, s.tenant, placed.id, { amount: 1, paidAt: now, userId: null }),
      ),
    ).rejects.toThrow(/schon bezahlt/);
  });
});
