import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  closePurchaseOrder,
  createPurchaseOrder,
  getPurchaseOrder,
  markPurchaseSent,
  saveSupplier,
  saveSupplierItem,
} from "./queries/purchasing.js";
import { listAutomationLog, pauseAutomation } from "./queries/automations.js";
import {
  deleteReorderRule,
  effectiveReorderTemplate,
  listReorderRules,
  recordReorderSend,
  reorderConfig,
  reorderDrafts,
  reorderTenants,
  runReorder,
  saveReorderConfig,
  saveReorderRule,
  saveReorderTemplate,
  type ReorderRuleInput,
} from "./queries/reorder-rules.js";
import { bookStock, setMinStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { products, suppliers, tenants, user } from "./schema/index.js";

/* KI Automat – Nachbestellen (M21): Regeln, tägliche Prüfung, Bündelung, Schutz vor Doppelbestellung. */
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

/** Firma mit Kaffee (Bestand 3, Mindestbestand 5) und Tee (Bestand 20, Mindestbestand 5) */
async function setup() {
  const userId = randomUUID();
  const label = `ek-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  return inTenant(async (tx) => {
    const variantOf = async (title: string, stock: number) => {
      const id = await saveProduct(tx, tenant, {
        title,
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `${title.toUpperCase()}-${label}-${run}`,
            ean: null,
            priceGross: 1000,
            taxRate: 7,
          },
        ],
      });
      const variant = (await getProduct(tx, id))!.variants[0]!.id;
      await bookStock(tx, tenant, { variantId: variant, quantity: stock, reason: "receipt" });
      await setMinStock(tx, variant, 5);
      return { productId: id, variant };
    };
    const kaffee = await variantOf("Kaffee", 3);
    const tee = await variantOf("Tee", 20);
    const supplierId = await saveSupplier(tx, tenant, {
      name: "Rösterei Nord",
      contactName: "Frau Bohne",
      email: "Einkauf@Roesterei.example",
      phone: "",
      customerNumber: "K-77",
      leadTimeDays: 7,
      notes: "",
      active: true,
    });
    return { tenant, inTenant, userId, kaffee, tee, supplierId };
  });
}

// 06:00 und 08:00 in Berlin
const EARLY = new Date("2027-01-04T05:00:00Z");
const DAY1 = new Date("2027-01-04T07:00:00Z");
const DAY2 = new Date("2027-01-05T07:00:00Z");
type Setup = Awaited<ReturnType<typeof setup>>;

const rule = (s: Setup, extra: Partial<ReorderRuleInput> = {}) =>
  s.inTenant((tx) =>
    saveReorderRule(tx, s.tenant, {
      variantId: s.kaffee.variant,
      supplierId: s.supplierId,
      minStock: 5,
      quantity: 20,
      email: null,
      mode: "approval",
      active: true,
      ...extra,
    }),
  );
const enable = (s: Setup, now = EARLY) =>
  s.inTenant((tx) =>
    saveReorderConfig(tx, s.tenant, { enabled: true, hour: 7, userId: s.userId }, now),
  );
const check = (s: Setup, now: Date, force = false) =>
  s.inTenant((tx) => runReorder(tx, s.tenant, { now, force }));

describe("Nachbestellen (M21)", () => {
  it("Mindestbestand erreicht → Entwurf mit fester Menge, einmal am Tag, nicht doppelt", async () => {
    const s = await setup();
    await rule(s);
    expect(await check(s, DAY1)).toBeNull(); // noch aus
    await enable(s);
    expect(await check(s, EARLY)).toBeNull(); // vor 7 Uhr
    const first = (await check(s, DAY1))!;
    expect(first.orders).toMatchObject([{ supplierName: "Rösterei Nord", send: false }]);
    expect(await check(s, DAY1)).toBeNull(); // heute schon gelaufen
    const order = (await s.inTenant((tx) => getPurchaseOrder(tx, first.orders[0]!.id)))!;
    expect(order.order).toMatchObject({ status: "draft", origin: "reorder", mailTo: null });
    expect(order.lines).toMatchObject([{ variantId: s.kaffee.variant, quantity: 20 }]);
    expect(await s.inTenant((tx) => reorderDrafts(tx))).toMatchObject([
      { to: "einkauf@roesterei.example", lines: ["20 × Kaffee"] },
    ]);

    // Solange die Bestellung offen ist, kommt keine zweite – danach schon
    expect((await check(s, DAY2))!.orders).toEqual([]);
    await s.inTenant(async (tx) => {
      await markPurchaseSent(tx, order.order.id, "x@example.com", DAY2);
      await closePurchaseOrder(tx, order.order.id);
    });
    expect((await check(s, DAY2, true))!.orders).toHaveLength(1);
  });

  it("auch von Hand Bestelltes zählt, genug Bestand löst nichts aus", async () => {
    const s = await setup();
    await rule(s);
    await rule(s, { variantId: s.tee.variant });
    await enable(s);
    await s.inTenant((tx) =>
      createPurchaseOrder(tx, s.tenant, {
        supplierId: s.supplierId,
        lines: [{ variantId: s.kaffee.variant, quantity: 1 }],
      }),
    );
    expect((await check(s, DAY1))!.orders).toEqual([]);
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, { variantId: s.tee.variant, quantity: -15, reason: "correction" }),
    );
    // Genau am Mindestbestand (5) wird bestellt
    expect((await check(s, DAY2))!.orders).toHaveLength(1);
  });

  it("bündelt je Lieferant, trennt nach Modus und Adresse", async () => {
    const s = await setup();
    await s.inTenant((tx) => setMinStock(tx, s.tee.variant, 50));
    await rule(s, { mode: "auto" });
    await rule(s, { variantId: s.tee.variant, minStock: 50, quantity: 7, mode: "auto" });
    await enable(s);
    const both = (await check(s, DAY1))!;
    expect(both.orders).toHaveLength(1);
    expect(both.orders[0]!.send).toBe(true);
    const detail = (await s.inTenant((tx) => getPurchaseOrder(tx, both.orders[0]!.id)))!;
    expect(detail.lines.map((l) => l.quantity).sort()).toEqual([20, 7]);

    const t = await setup();
    await rule(t);
    await rule(t, { variantId: t.tee.variant, minStock: 50, email: " Lager@Example.com " });
    await enable(t);
    const split = (await check(t, DAY1))!;
    expect(split.orders).toHaveLength(2);
    expect((await t.inTenant((tx) => reorderDrafts(tx))).map((d) => d.to).sort()).toEqual([
      "einkauf@roesterei.example",
      "lager@example.com",
    ]);
  });

  it("zwei gleichzeitige Prüfungen bestellen einmal", async () => {
    const s = await setup();
    await rule(s);
    await enable(s);
    const runs = await Promise.all([check(s, DAY1), check(s, DAY1), check(s, DAY1, true)]);
    expect(runs.flatMap((r) => r?.orders ?? [])).toHaveLength(1);
  });

  it("ein Lieferant mit Fehler hält die anderen nicht auf", async () => {
    const s = await setup();
    const other = await s.inTenant((tx) =>
      saveSupplier(tx, s.tenant, {
        name: "Teehaus",
        contactName: "",
        email: "tee@example.com",
        phone: "",
        customerNumber: "",
        leadTimeDays: null,
        notes: "",
        active: true,
      }),
    );
    await rule(s);
    await rule(s, { variantId: s.tee.variant, minStock: 50, supplierId: other });
    await enable(s);
    await s.inTenant((tx) =>
      tx
        .update(suppliers)
        .set({ active: false })
        .where(sql`${suppliers.id} = ${s.supplierId}`),
    );
    const run = (await check(s, DAY1))!;
    expect(run.orders).toMatchObject([{ supplierName: "Teehaus" }]);
    expect(run.problems).toEqual(["Rösterei Nord: Der Lieferant ist deaktiviert."]);
    const rules = await s.inTenant((tx) => listReorderRules(tx));
    expect(rules.find((r) => r.variantId === s.kaffee.variant)!.lastError).toMatch(/deaktiviert/);
  });

  it("aus, angehalten, Regel aus oder Artikel inaktiv: nichts passiert", async () => {
    const s = await setup();
    await rule(s, { active: false });
    await enable(s);
    expect((await reorderTenants(app)).map((t) => t.id)).not.toContain(s.tenant);
    expect((await check(s, DAY1, true))!.orders).toEqual([]);
    await rule(s);
    expect((await reorderTenants(app)).map((t) => t.id)).toContain(s.tenant);
    await s.inTenant((tx) => tx.update(products).set({ active: false }));
    expect((await check(s, DAY1, true))!.orders).toEqual([]);
    await s.inTenant((tx) => tx.update(products).set({ active: true }));
    await s.inTenant((tx) => pauseAutomation(tx, s.tenant, s.userId));
    expect(await check(s, DAY1, true)).toBeNull();
    expect((await reorderTenants(app)).map((t) => t.id)).not.toContain(s.tenant);
  });

  it("nach der Uhrzeit eingeschaltet: erste Prüfung am nächsten Tag", async () => {
    const s = await setup();
    await rule(s);
    await enable(s, DAY1);
    expect(await check(s, DAY1)).toBeNull();
    expect((await check(s, DAY2))!.orders).toHaveLength(1);
    // Erneut speichern ohne Änderung verschiebt nichts
    await enable(s, DAY1);
    expect((await s.inTenant((tx) => reorderConfig(tx))).lastRunOn).toBe("2027-01-05");
  });

  it("Regel prüft Adresse und Menge und setzt den Mindestbestand des Artikels", async () => {
    const s = await setup();
    await s.inTenant((tx) =>
      saveSupplierItem(tx, s.tenant, {
        supplierId: s.supplierId,
        variantId: s.kaffee.variant,
        supplierSku: "RN-1",
        purchasePrice: 450,
        minQuantity: 24,
        preferred: true,
      }),
    );
    expect((await rule(s, { minStock: 9 })).notice).toMatch(/ab 24 Stück/);
    expect((await rule(s, { minStock: 9, quantity: 24 })).notice).toBeNull();
    const [view] = await s.inTenant((tx) => listReorderRules(tx));
    expect(view).toMatchObject({ minStock: 9, quantity: 24, minQuantity: 24, title: "Kaffee" });
    await expect(rule(s, { quantity: 0 })).rejects.toThrow(/Bestellmenge/);
    await s.inTenant((tx) => tx.update(suppliers).set({ email: null }));
    await expect(rule(s)).rejects.toThrow(/fehlt die E-Mail/);
    await rule(s, { email: "a@example.com" });
    await s.inTenant((tx) => deleteReorderRule(tx, view!.id));
    expect(await s.inTenant((tx) => listReorderRules(tx))).toEqual([]);
  });

  it("Vorlage: Lieferant vor Firma, Fehler und Versand stehen an Bestellung und Protokoll", async () => {
    const s = await setup();
    const save = (supplierId: string | null, subject: string, body: string) =>
      s.inTenant((tx) => saveReorderTemplate(tx, s.tenant, { supplierId, subject, body }));
    await expect(save(null, "", "ohne Liste")).rejects.toThrow(/positionen/);
    await save(null, "Firma", "{{positionen}}");
    await save(s.supplierId, "", "Nord: {{positionen}}");
    await s.inTenant(async (tx) => {
      const [supplier] = await tx.select().from(suppliers);
      expect(effectiveReorderTemplate(await reorderConfig(tx), supplier!)).toEqual({
        subject: "Firma",
        body: "Nord: {{positionen}}",
      });
    });
    await rule(s, { mode: "auto" });
    await enable(s);
    const { orders } = (await check(s, DAY1))!;
    const order = orders[0]!;
    await s.inTenant((tx) =>
      recordReorderSend(tx, s.tenant, order, { error: "Zeitüberschreitung" }),
    );
    expect(await s.inTenant((tx) => reorderDrafts(tx))).toMatchObject([
      { sendError: "Zeitüberschreitung" },
    ]);
    await s.inTenant((tx) => markPurchaseSent(tx, order.id, "x@example.com", DAY1));
    expect((await s.inTenant((tx) => getPurchaseOrder(tx, order.id)))!.order.sendError).toBeNull();
    const log = await s.inTenant((tx) => listAutomationLog(tx));
    expect(log.some((l) => /nicht verschickt – Zeitüberschreitung/.test(l.message))).toBe(true);
  });

  it("Mandantentrennung: fremde Artikel und Regeln bleiben unerreichbar", async () => {
    const s = await setup();
    const t = await setup();
    await rule(s);
    await expect(rule(t, { variantId: s.kaffee.variant })).rejects.toThrow(/nicht gefunden/);
    await expect(rule(t, { supplierId: s.supplierId })).rejects.toThrow(/nicht gefunden/);
    const [view] = await s.inTenant((tx) => listReorderRules(tx));
    await t.inTenant((tx) => deleteReorderRule(tx, view!.id));
    expect(await t.inTenant((tx) => listReorderRules(tx))).toEqual([]);
    expect(await s.inTenant((tx) => listReorderRules(tx))).toHaveLength(1);
  });
});
