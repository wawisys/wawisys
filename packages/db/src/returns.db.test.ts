import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { DEFAULT_INVOICE_SETTINGS } from "./dunning-rules.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { createCustomer, setCustomerInvoiceTerms } from "./queries/customers.js";
import { createInvoice, getInvoiceForOrder } from "./queries/invoices.js";
import {
  invoiceCustomer,
  invoiceNumberOf,
  listOpenItems,
  saveInvoiceSettings,
} from "./queries/invoicing.js";
import { getOrder, markOrderPaid, placeOrder, shipOrder } from "./queries/orders.js";
import {
  createReturn,
  listCreditNotes,
  listReturns,
  REFUND_MAIL,
  ReturnError,
  settleReturn,
  settlementFor,
} from "./queries/returns.js";
import { bookStock, stockForVariants } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { buildCiiXml } from "./e-invoice.js";
import {
  companyProfiles,
  jobs,
  orderReturns,
  orders,
  shops,
  stockMovements,
  tenants,
  user,
} from "./schema/index.js";

/* Rücksendungen, Erstattung und Gutschrift (Sprint C8). */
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

  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};
const buyer = `retoure-${run}@example.com`;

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
  const label = `ret-${created.length}`;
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
    return { tenant, inTenant, shopId: shop!.id, variant, userId };
  });
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Zwei Zangen bestellen, bezahlen (außer auf Rechnung), versenden, Rechnung anlegen */
async function shipped(s: Setup, provider = "prepayment") {
  const placed = await s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addToCart(tx, s.tenant, cartId, s.variant, 2);
    return placeOrder(tx, {
      tenantId: s.tenant,
      shopId: s.shopId,
      cartId,
      email: buyer,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: provider,
      note: "",
      test: false,
      smallBusiness: false,
      allowSubscriptions: false,
      sessionEmail: buyer,
    });
  });
  await s.inTenant(async (tx) => {
    if (provider !== "invoice") await markOrderPaid(tx, s.tenant, placed.id);
    await shipOrder(tx, s.tenant, placed.id, { carrier: "dhl", trackingNumber: null });
    await createInvoice(tx, s.tenant, placed.id);
  });
  return (await s.inTenant((tx) => getOrder(tx, placed.id)))!;
}

/** Meldung der Datenbank hinter dem Fehler von Drizzle */
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => "kein Fehler",
    (error: Error & { cause?: Error }) => `${error.message} ${error.cause?.message ?? ""}`,
  );

const stock = (s: Setup) =>
  s.inTenant((tx) => stockForVariants(tx, [s.variant])).then((m) => m.get(s.variant));

describe("Rücksendung", () => {
  it("bucht zurück, erstattet anteilig und legt Gutschriften im eigenen Nummernkreis an", async () => {
    const s = await setup();
    const order = await shipped(s);
    expect(await stock(s)).toBe(8);
    const item = order.items[0]!;

    const first = await s.inTenant((tx) =>
      createReturn(tx, s.tenant, {
        orderId: order.id,
        reason: "withdrawal",
        lines: [{ orderItemId: item.id, quantity: 1, restock: true }],
        shipping: 0,
        userId: s.userId,
      }),
    );
    expect(first.itemsAmount).toBe(1000);
    expect(first.refundStatus).toBe("open");
    expect(await stock(s)).toBe(9);
    // Rücksendung geht ins Lager, aus dem verkauft wurde – mit eigenem Grund
    const moves = await owner
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.orderId, order.id));
    expect(moves.map((m) => m.reason).sort()).toEqual(["return", "sale"]);

    expect(settlementFor(order)).toBe("manual");
    const settled = await s.inTenant((tx) =>
      settleReturn(tx, s.tenant, first.id, { status: "manual", userId: s.userId }),
    );
    expect(settled.orderReturn.refundStatus).toBe("manual");
    const note = settled.creditNote!;
    expect(note.displayNumber).toBe("GS-00001");
    expect(note.kind).toBe("credit_note");
    const invoice = await s.inTenant((tx) => getInvoiceForOrder(tx, order.id));
    expect(invoice!.kind).toBe("invoice");
    expect(note.correctsInvoiceId).toBe(invoice!.id);
    expect(note.data.creditNote?.invoiceNumber).toBe(invoice!.displayNumber);
    expect(note.data.lines).toHaveLength(1);
    expect(note.data.total.gross).toBe(1000);
    expect(note.data.taxGroups[0]).toMatchObject({ rate: 19, gross: 1000, tax: 160 });
    // E-Rechnung als Gutschrift mit Bezug
    const xml = buildCiiXml(note, "en16931");
    expect(xml).toContain("<ram:TypeCode>381</ram:TypeCode>");
    expect(xml).toContain(`<ram:IssuerAssignedID>${invoice!.displayNumber}</ram:IssuerAssignedID>`);
    expect((await s.inTenant((tx) => getOrder(tx, order.id)))!.credited).toBe(1000);
    // Mail an den Kunden
    const mails = await owner
      .select({ payload: jobs.payload })
      .from(jobs)
      .where(
        sql`${jobs.payload}->>'template' = ${REFUND_MAIL} and ${jobs.payload}->>'orderId' = ${order.id}`,
      );
    expect(mails).toHaveLength(1);

    // Zweimal abschließen geht nicht
    await expect(
      s.inTenant((tx) => settleReturn(tx, s.tenant, first.id, { status: "manual" })),
    ).rejects.toThrow(ReturnError);

    // Das zweite Stück kommt beschädigt zurück: kein Bestand, aber erstattet
    const second = await s.inTenant((tx) =>
      createReturn(tx, s.tenant, {
        orderId: order.id,
        reason: "defective",
        lines: [{ orderItemId: item.id, quantity: 1, restock: false }],
        shipping: 0,
      }),
    );
    expect(await stock(s)).toBe(9);
    const again = await s.inTenant((tx) =>
      settleReturn(tx, s.tenant, second.id, { status: "manual" }),
    );
    expect(again.creditNote!.displayNumber).toBe("GS-00002");
    expect(await s.inTenant((tx) => listCreditNotes(tx, order.id))).toHaveLength(2);
    // Rechnungsnummer bleibt die der Rechnung
    expect(await s.inTenant((tx) => invoiceNumberOf(tx, order.id))).toBe(invoice!.displayNumber);

    // Mehr geht nicht zurück
    await expect(
      s.inTenant((tx) =>
        createReturn(tx, s.tenant, {
          orderId: order.id,
          reason: "other",
          lines: [{ orderItemId: item.id, quantity: 1, restock: true }],
          shipping: 0,
        }),
      ),
    ).rejects.toThrow(/vollständig/);
    const all = await s.inTenant((tx) => listReturns(tx, order.id));
    expect(all.map((r) => r.creditNoteNumber)).toEqual(["GS-00001", "GS-00002"]);
    expect((await s.inTenant((tx) => getOrder(tx, order.id)))!.credited).toBe(2000);
  });

  it("nur nach dem Versand und nur Positionen der Bestellung", async () => {
    const s = await setup();
    const order = await shipped(s);
    const other = await setup();
    const foreign = await shipped(other);
    await expect(
      s.inTenant((tx) =>
        createReturn(tx, s.tenant, {
          orderId: order.id,
          reason: "other",
          lines: [{ orderItemId: foreign.items[0]!.id, quantity: 1, restock: true }],
          shipping: 0,
        }),
      ),
    ).rejects.toThrow(/gehört nicht/);
    await expect(
      s.inTenant((tx) =>
        createReturn(tx, s.tenant, {
          orderId: order.id,
          reason: "other",
          lines: [{ orderItemId: order.items[0]!.id, quantity: 1, restock: true }],
          shipping: order.shippingCost + 1,
        }),
      ),
    ).rejects.toThrow(/Versand/);
    // Fremde Bestellung ist über RLS unsichtbar
    await expect(
      s.inTenant((tx) =>
        createReturn(tx, s.tenant, {
          orderId: foreign.id,
          reason: "other",
          lines: [{ orderItemId: foreign.items[0]!.id, quantity: 1, restock: true }],
          shipping: 0,
        }),
      ),
    ).rejects.toThrow(/nicht gefunden/);
  });

  it("Kauf auf Rechnung: Gutschrift mindert den offenen Posten", async () => {
    const s = await setup();
    await s.inTenant(async (tx) => {
      await saveInvoiceSettings(tx, s.tenant, { ...DEFAULT_INVOICE_SETTINGS, enabled: true });
      const customer = await createCustomer(tx, s.tenant, {
        email: buyer,
        firstName: "Erika",
        lastName: "Mustermann",
        company: null,
        phone: null,
        billingAddress: address,
        shippingAddress: null,
        note: "",
      });
      await setCustomerInvoiceTerms(tx, customer.id, {
        invoiceAllowed: true,
        paymentTermDays: 30,
        creditLimit: null,
      });
    });
    const order = await shipped(s, "invoice");
    expect(settlementFor(order)).toBe("credited");
    const item = order.items[0]!;
    const part = await s.inTenant((tx) =>
      createReturn(tx, s.tenant, {
        orderId: order.id,
        reason: "withdrawal",
        lines: [{ orderItemId: item.id, quantity: 1, restock: true }],
        shipping: 0,
      }),
    );
    await s.inTenant((tx) => settleReturn(tx, s.tenant, part.id, { status: "credited" }));
    const open = await s.inTenant((tx) => listOpenItems(tx, { includeTest: false }));
    expect(open.find((o) => o.id === order.id)?.credited).toBe(1000);
    expect((await s.inTenant((tx) => invoiceCustomer(tx, buyer)))!.open).toBe(order.total - 1000);

    const rest = await s.inTenant((tx) =>
      createReturn(tx, s.tenant, {
        orderId: order.id,
        reason: "withdrawal",
        lines: [{ orderItemId: item.id, quantity: 1, restock: true }],
        shipping: order.shippingCost,
      }),
    );
    const done = await s.inTenant((tx) =>
      settleReturn(tx, s.tenant, rest.id, { status: "credited" }),
    );
    expect(done.creditNote!.data.creditNote?.refund).toBe("credited");
    // Ganz gutgeschrieben: nicht mehr offen, nichts mehr zu mahnen
    const after = await s.inTenant((tx) => listOpenItems(tx, { includeTest: false }));
    expect(after.some((o) => o.id === order.id)).toBe(false);
    expect((await s.inTenant((tx) => invoiceCustomer(tx, buyer)))!.open).toBe(0);
  });

  it("App-Rolle darf Rücksendungen nicht löschen, andere Firmen sehen sie nicht", async () => {
    const s = await setup();
    const order = await shipped(s);
    await s.inTenant((tx) =>
      createReturn(tx, s.tenant, {
        orderId: order.id,
        reason: "other",
        lines: [{ orderItemId: order.items[0]!.id, quantity: 1, restock: true }],
        shipping: 0,
      }),
    );
    expect(
      await failure(
        s.inTenant((tx) => tx.delete(orderReturns).where(eq(orderReturns.orderId, order.id))),
      ),
    ).toMatch(/permission denied/);
    const other = await setup();
    expect(await other.inTenant((tx) => tx.select().from(orderReturns))).toHaveLength(0);
    // Mehr als bezahlt lässt sich nicht gutschreiben
    expect(
      await failure(
        s.inTenant((tx) =>
          tx
            .update(orders)
            .set({ credited: order.total + 1 })
            .where(eq(orders.id, order.id)),
        ),
      ),
    ).toMatch(/orders_credited/);
  });
});
