import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, berlinToday } from "./batch-rules.js";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addOfferToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { startBatchOffer } from "./queries/offers.js";
import { placeOrder } from "./queries/orders.js";
import { reorderSuggestions, saveSupplier, saveSupplierItem } from "./queries/purchasing.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import {
  products,
  shops,
  stockBatches,
  stockMovements,
  tenants,
  user,
  variants,
} from "./schema/index.js";

/*
 * KI Automat Sprint 7 – Nachbestellung mit MHD (Konzept, Abschnitt 12): 4 Stück am Tag, 7 Tage
 * Lieferzeit, 12 Stück Mindestbestand → Meldebestand 40. Verkäufe im MHD-Angebot zählen nicht zum
 * Abverkauf, bei Ware mit Charge begrenzt die Haltbarkeit die Menge, unter 28 Tagen Verkaufsdaten
 * zählt nur der Mindestbestand.
 */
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
const DAY = 86_400_000;
const today = berlinToday();
const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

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

/** Firma mit Butterkeksen (Charge, Mindestbestand 12) und Lieferant mit 7 Tagen Lieferzeit */
async function setup() {
  const userId = randomUUID();
  const label = `nachbestellung-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const [shop] = await inTenant((tx) => tx.select().from(shops));
  const { productId, variant } = await inTenant(async (tx) => {
    const id = await saveProduct(tx, tenant, {
      title: "Butterkekse",
      description: "Knusprig.",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        { optionValues: {}, sku: `N-${label}-${run}`, ean: null, priceGross: 349, taxRate: 7 },
      ],
    });
    return { productId: id, variant: (await getProduct(tx, id))!.variants[0]!.id };
  });
  await inTenant(async (tx) => {
    await tx.update(products).set({ batchTracked: true }).where(eq(products.id, productId));
    await tx.update(variants).set({ minStock: 12 }).where(eq(variants.id, variant));
  });
  const supplierId = await inTenant(async (tx) => {
    const id = await saveSupplier(tx, tenant, {
      name: "Backhaus Nord",
      contactName: "",
      email: null,
      phone: "",
      customerNumber: "",
      leadTimeDays: 7,
      notes: "",
      active: true,
    });
    await saveSupplierItem(tx, tenant, {
      supplierId: id,
      variantId: variant,
      supplierSku: "BN-1",
      purchasePrice: 150,
      minQuantity: 1,
      preferred: true,
    });
    return id;
  });
  return { tenant, inTenant, shopId: shop!.id, variant, supplierId };
}
type Setup = Awaited<ReturnType<typeof setup>>;

/** Wareneingang mit Charge, Buchung und Charge `daysAgo` Tage zurückdatiert */
async function receive(
  s: Setup,
  number: string,
  quantity: number,
  bestBefore: string,
  daysAgo: number,
) {
  await s.inTenant((tx) =>
    bookStock(tx, s.tenant, {
      variantId: s.variant,
      quantity,
      reason: "receipt",
      batch: { number, bestBefore },
    }),
  );
  // eine Minute jünger, sonst rundet das Alter des Artikels auf den nächsten Tag
  const at = new Date(Date.now() - daysAgo * DAY + 60_000);
  const [batch] = await owner
    .update(stockBatches)
    .set({ createdAt: at })
    .where(and(eq(stockBatches.variantId, s.variant), eq(stockBatches.number, number)))
    .returning({ id: stockBatches.id });
  await owner
    .update(stockMovements)
    .set({ createdAt: at })
    .where(and(eq(stockMovements.batchId, batch!.id), eq(stockMovements.reason, "receipt")));
  return batch!.id;
}

/** Verkauf ohne Bestellung (normaler Abverkauf), `daysAgo` Tage zurückdatiert */
async function sell(s: Setup, quantity: number, daysAgo: number) {
  await s.inTenant((tx) =>
    bookStock(tx, s.tenant, { variantId: s.variant, quantity: -quantity, reason: "sale" }),
  );
  await owner
    .update(stockMovements)
    .set({ createdAt: new Date(Date.now() - daysAgo * DAY) })
    .where(
      and(
        eq(stockMovements.variantId, s.variant),
        eq(stockMovements.reason, "sale"),
        sql`${stockMovements.orderId} is null`,
        sql`${stockMovements.createdAt} > now() - interval '1 minute'`,
      ),
    );
}

async function buyOffer(s: Setup, offerId: string, quantity: number) {
  await s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addOfferToCart(tx, s.tenant, cartId, offerId, quantity);
    await placeOrder(tx, {
      tenantId: s.tenant,
      shopId: s.shopId,
      cartId,
      email: `kunde-${run}@example.com`,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
      allowSubscriptions: false,
    });
  });
}

const suggestion = async (s: Setup) => {
  const list = await s.inTenant((tx) => reorderSuggestions(tx));
  return list.find((r) => r.variantId === s.variant);
};

describe("Nachbestellung mit MHD (Sprint 7)", () => {
  it("Meldebestand 40, ohne Angebotsverkäufe, Obergrenze aus Erfahrung und Feld", async () => {
    const s = await setup();
    // Charge A vor 60 Tagen, 80 Tage haltbar; 240 verkauft (4 am Tag über 60 Tage)
    await receive(s, "A", 250, addDays(today, 20), 60);
    await sell(s, 240, 30);
    // Charge B vor 50 Tagen, 80 Tage haltbar: im MHD-Angebot, 5 davon verkauft
    const batchB = await receive(s, "B", 30, addDays(today, 30), 50);
    const offer = await s.inTenant((tx) => startBatchOffer(tx, s.tenant, { batchId: batchB }));
    await buyOffer(s, offer.id, 5);

    const r = await suggestion(s);
    expect(r).toBeDefined();
    expect(r!.sold).toBe(240);
    expect(r!.offerSold).toBe(5);
    expect(r!.windowDays).toBe(60);
    expect(r!.lowData).toBe(false);
    // Die Charge im Angebot zählt nicht als Bestand – sie soll gerade abverkauft werden
    expect(r!.onHand).toBe(10);
    // Erfahrung: (80 + 80) / 2 = 80 Tage; 4 × 80 − 0 Rest beim Eintreffen = 320 – greift nicht
    expect(r!.shelfLife).toEqual({ days: 80, source: "experience" });
    expect(r!.cap).toBe(320);
    // Bedarf 4 × (7 + 28) = 140, + 12 = 152 − 10 = 142
    expect(r!.quantity).toBe(142);
    expect(r!.steps).toEqual([
      "Abverkauf: 240 in 60 Tagen, ohne 5 im MHD-Angebot = 4 pro Tag",
      "Meldebestand: 4 × 7 Tage Lieferzeit = 28, + 12 Mindestbestand = 40",
      "Verfügbar: 10 Bestand + 0 bestellt = 10 – nicht mehr als 40, also bestellen",
      "Bedarf bis 35 Tage: 4 × 35 = 140, + 12 Mindestbestand = 152 → 152 − 10 = 142 Stück",
      "MHD-Obergrenze: haltbar 80 Tage (aus den letzten Wareneingängen), 4 × 80 − 0 Rest beim Eintreffen = höchstens 320 – greift nicht",
    ]);

    // Feld am Lieferanten: 20 Tage → 4 × 20 − 0 = 80
    const item = {
      supplierId: s.supplierId,
      variantId: s.variant,
      supplierSku: "BN-1",
      purchasePrice: 150,
      preferred: true,
    };
    await s.inTenant((tx) =>
      saveSupplierItem(tx, s.tenant, { ...item, minQuantity: 1, shelfLifeDays: 20 }),
    );
    const capped = await suggestion(s);
    expect(capped!.shelfLife).toEqual({ days: 20, source: "field" });
    expect(capped!.cap).toBe(80);
    expect(capped!.quantity).toBe(80);
    expect(capped!.overCap).toBe(false);
    expect(capped!.steps.at(-1)).toBe(
      "MHD-Obergrenze: haltbar 20 Tage, 4 × 20 − 0 Rest beim Eintreffen = höchstens 80 → 80 Stück",
    );

    // Ohne Angabe der Haltbarkeit bleibt das Feld beim Speichern unverändert (Import)
    await s.inTenant((tx) => saveSupplierItem(tx, s.tenant, { ...item, minQuantity: 100 }));
    const over = await suggestion(s);
    expect(over!.shelfLife).toEqual({ days: 20, source: "field" });
    expect(over!.quantity).toBe(100);
    expect(over!.overCap).toBe(true);
    expect(over!.steps.at(-1)).toBe(
      "Mindestmenge des Lieferanten 100 → 100 Stück – mehr, als vor dem MHD verkauft wird",
    );
  });

  it("unter 28 Tagen Verkaufsdaten nur Mindestbestand, gekennzeichnet", async () => {
    const s = await setup();
    await receive(s, "C", 50, addDays(today, 60), 10);
    await sell(s, 40, 5);
    const r = await suggestion(s);
    expect(r!.lowData).toBe(true);
    expect(r!.onHand).toBe(10);
    // Kein Abverkauf → Auffüllen bis 2 × Mindestbestand = 24; ohne Abverkauf keine MHD-Obergrenze
    expect(r!.quantity).toBe(14);
    expect(r!.cap).toBeNull();
    expect(r!.steps[0]).toBe(
      "Weniger als 28 Tage Verkaufsdaten: Abverkauf zählt noch nicht, nur Mindestbestand und Abos.",
    );
    expect(r!.steps).toContain("Auffüllen bis 24 → 14 Stück");
  });
});
