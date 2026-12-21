import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  addPurchaseLine,
  closePurchaseOrder,
  createPurchaseOrder,
  deletePurchaseOrder,
  deleteSupplier,
  getPurchaseOrder,
  itemsOfSupplier,
  listPurchaseOrders,
  listSuppliers,
  markPurchaseOrdered,
  onOrderByVariant,
  PurchaseError,
  receivePurchaseOrder,
  removeSupplierItem,
  reorderQuantity,
  reorderSuggestions,
  saveSupplier,
  saveSupplierItem,
  setTargetStock,
  suppliersOfVariant,
  updatePurchaseLine,
} from "./queries/purchasing.js";
import { saveSet } from "./queries/sets.js";
import { bookStock, listMovements, setMinStock, stockForVariants } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { purchaseOrders, suppliers, tenants, user } from "./schema/index.js";

/* Einkauf (Phase K): Lieferanten, Bestellvorschlag, Bestellung, Wareneingang. */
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

describe("Einkauf", () => {
  it("Vorschlagsmenge: bis zum Zielbestand, abzüglich Bestelltem, mindestens Mindestmenge", () => {
    const base = { onHand: 3, onOrder: 0, minStock: 5, targetStock: null, minQuantity: 1 };
    expect(reorderQuantity(base)).toBe(7); // 2 × 5 − 3
    expect(reorderQuantity({ ...base, targetStock: 20 })).toBe(17);
    expect(reorderQuantity({ ...base, onOrder: 3 })).toBe(0); // 3 + 3 > 5
    expect(reorderQuantity({ ...base, onOrder: 2 })).toBe(5); // 5 ≤ 5 → 10 − 5
    expect(reorderQuantity({ ...base, minQuantity: 12 })).toBe(12);
    expect(reorderQuantity({ ...base, minStock: 0, onHand: 0 })).toBe(1);
    expect(reorderQuantity({ ...base, onHand: -2 })).toBe(10);
  });

  it("Lieferant, Einkaufsdaten, Vorschlag → Bestellung → Wareneingang", async () => {
    const s = await setup();
    await s.inTenant(async (tx) => {
      // Lieferant: E-Mail klein, Name eindeutig
      const [supplier] = await listSuppliers(tx);
      expect(supplier).toMatchObject({ email: "einkauf@roesterei.example", itemCount: 0 });
      await expect(
        saveSupplier(tx, s.tenant, { ...supplier!, id: undefined, name: "rösterei nord" }),
      ).rejects.toBeInstanceOf(PurchaseError);

      // Einkaufsdaten: der einzige Lieferant wird Hauptlieferant
      await saveSupplierItem(tx, s.tenant, {
        supplierId: s.supplierId,
        variantId: s.kaffee.variant,
        supplierSku: "RN-500",
        purchasePrice: 450,
        minQuantity: 6,
        preferred: false,
      });
      expect((await suppliersOfVariant(tx, s.kaffee.variant))[0]).toMatchObject({
        supplierSku: "RN-500",
        purchasePrice: 450,
        preferred: true,
        onHand: 3,
      });
      expect((await itemsOfSupplier(tx, s.supplierId)).map((i) => i.title)).toEqual(["Kaffee"]);

      // Vorschlag: nur Kaffee (3 ≤ 5), 7 Stück (2 × 5 − 3), Mindestmenge 6 reicht
      await setTargetStock(tx, s.kaffee.variant, null);
      const suggestions = await reorderSuggestions(tx);
      expect(suggestions).toHaveLength(1);
      expect(suggestions[0]).toMatchObject({
        variantId: s.kaffee.variant,
        quantity: 7,
        supplier: { id: s.supplierId, name: "Rösterei Nord" },
        supplierSku: "RN-500",
        purchasePrice: 450,
      });

      // Bestellung aus dem Vorschlag: Snapshot mit Lieferanten-Nummer und EK
      const order = await createPurchaseOrder(tx, s.tenant, {
        supplierId: s.supplierId,
        lines: [{ variantId: s.kaffee.variant, quantity: 7 }],
        userId: s.userId,
      });
      expect(order.number).toBe(1001);
      // Gleiche Variante nochmal → Menge zusammen, dann Tee dazu und Preis ändern
      await addPurchaseLine(tx, s.tenant, order.id, { variantId: s.kaffee.variant, quantity: 3 });
      await addPurchaseLine(tx, s.tenant, order.id, { variantId: s.tee.variant, quantity: 4 });
      let detail = (await getPurchaseOrder(tx, order.id))!;
      expect(detail.lines.map((l) => [l.title, l.quantity, l.price, l.supplierSku])).toEqual([
        ["Kaffee", 10, 450, "RN-500"],
        ["Tee", 4, null, ""],
      ]);
      await updatePurchaseLine(tx, detail.lines[1]!.id, { quantity: 4, price: 300 });
      // Entwurf zählt schon als bestellt → kein Vorschlag mehr
      expect(await reorderSuggestions(tx)).toEqual([]);
      expect((await onOrderByVariant(tx)).get(s.kaffee.variant)).toBe(10);

      // Bestellt: erwartet in 7 Tagen (Lieferzeit)
      await markPurchaseOrdered(tx, order.id, new Date("2026-12-21T10:00:00Z"));
      detail = (await getPurchaseOrder(tx, order.id))!;
      expect(detail.order).toMatchObject({ status: "ordered", expectedAt: "2026-12-28" });
      expect(detail.totalNet).toBe(10 * 450 + 4 * 300);
      await expect(
        addPurchaseLine(tx, s.tenant, order.id, { variantId: s.tee.variant, quantity: 1 }),
      ).rejects.toThrow(/Nur Entwürfe/);

      // Teillieferung: 6 Kaffee → teilweise; dann 4 Kaffee + 4 Tee → erledigt
      const [kaffeeLine, teeLine] = detail.lines;
      expect(
        await receivePurchaseOrder(tx, s.tenant, order.id, {
          lines: [{ lineId: kaffeeLine!.id, quantity: 6 }],
          userId: s.userId,
        }),
      ).toBe("partial");
      expect((await stockForVariants(tx, [s.kaffee.variant])).get(s.kaffee.variant)).toBe(9);
      const [movement] = await listMovements(tx, s.kaffee.variant, 1);
      expect(movement).toMatchObject({
        reason: "receipt",
        quantity: 6,
        note: "Wareneingang EK-1001",
      });
      expect(
        await receivePurchaseOrder(tx, s.tenant, order.id, {
          lines: [
            { lineId: kaffeeLine!.id, quantity: 4 },
            { lineId: teeLine!.id, quantity: 4 },
          ],
        }),
      ).toBe("done");
      expect(
        Object.fromEntries(await stockForVariants(tx, [s.kaffee.variant, s.tee.variant])),
      ).toEqual({
        [s.kaffee.variant]: 13,
        [s.tee.variant]: 24,
      });
      await expect(
        receivePurchaseOrder(tx, s.tenant, order.id, {
          lines: [{ lineId: teeLine!.id, quantity: 1 }],
        }),
      ).rejects.toThrow(/abgeschlossen/);
      expect((await listPurchaseOrders(tx, { status: "open" })).length).toBe(0);
      expect((await listPurchaseOrders(tx))[0]).toMatchObject({ status: "done", openQuantity: 0 });
    });
  });

  it("Regeln: Entwurf löschen, Abschließen, keine Sets, Lieferant mit Bestellungen bleibt", async () => {
    const s = await setup();
    await s.inTenant(async (tx) => {
      // Leerer Entwurf lässt sich nicht bestellen, aber löschen
      const draft = await createPurchaseOrder(tx, s.tenant, {
        supplierId: s.supplierId,
        lines: [],
      });
      await expect(markPurchaseOrdered(tx, draft.id)).rejects.toThrow(/keine Positionen/);
      await expect(receivePurchaseOrder(tx, s.tenant, draft.id, { lines: [] })).rejects.toThrow(
        /Erst als bestellt/,
      );
      await deletePurchaseOrder(tx, draft.id);

      // Bestellt ohne Lieferung → abschließen = storniert; mit Teillieferung → erledigt
      const a = await createPurchaseOrder(tx, s.tenant, {
        supplierId: s.supplierId,
        lines: [{ variantId: s.tee.variant, quantity: 2 }],
      });
      expect(a.number).toBe(1001); // Nummer eines gelöschten Entwurfs wird wieder frei
      await markPurchaseOrdered(tx, a.id);
      await expect(deletePurchaseOrder(tx, a.id)).rejects.toBeInstanceOf(PurchaseError);
      expect(await closePurchaseOrder(tx, a.id)).toBe("cancelled");
      const b = await createPurchaseOrder(tx, s.tenant, {
        supplierId: s.supplierId,
        lines: [{ variantId: s.tee.variant, quantity: 5 }],
      });
      await markPurchaseOrdered(tx, b.id);
      const line = (await getPurchaseOrder(tx, b.id))!.lines[0]!;
      await receivePurchaseOrder(tx, s.tenant, b.id, { lines: [{ lineId: line.id, quantity: 2 }] });
      expect(await closePurchaseOrder(tx, b.id)).toBe("done");
      expect((await onOrderByVariant(tx)).get(s.tee.variant)).toBeUndefined();

      // Ein Set wird nicht eingekauft
      const setId = await saveProduct(tx, s.tenant, {
        title: "Probierset",
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `SET-${run}-${s.tenant.slice(0, 4)}`,
            ean: null,
            priceGross: 900,
            taxRate: 7,
          },
        ],
      });
      await saveSet(tx, s.tenant, setId, [{ variantId: s.kaffee.variant, quantity: 1 }]);
      const setVariant = (await getProduct(tx, setId))!.variants[0]!.id;
      await expect(
        saveSupplierItem(tx, s.tenant, {
          supplierId: s.supplierId,
          variantId: setVariant,
          supplierSku: "",
          purchasePrice: null,
          minQuantity: 1,
          preferred: true,
        }),
      ).rejects.toThrow(/Set/);
      await expect(
        createPurchaseOrder(tx, s.tenant, {
          supplierId: s.supplierId,
          lines: [{ variantId: setVariant, quantity: 1 }],
        }),
      ).rejects.toThrow(/Set/);

      // Zweiter Lieferant als Hauptlieferant; der erste fällt zurück; Entfernen gibt ihn wieder frei
      const second = await saveSupplier(tx, s.tenant, {
        name: "Teehaus Süd",
        contactName: "",
        email: null,
        phone: "",
        customerNumber: "",
        leadTimeDays: null,
        notes: "",
        active: true,
      });
      const item = {
        variantId: s.tee.variant,
        supplierSku: "",
        purchasePrice: 100,
        minQuantity: 1,
      };
      await saveSupplierItem(tx, s.tenant, { ...item, supplierId: s.supplierId, preferred: false });
      await saveSupplierItem(tx, s.tenant, { ...item, supplierId: second, preferred: true });
      let list = await suppliersOfVariant(tx, s.tee.variant);
      expect(list.map((i) => [i.supplierName, i.preferred])).toEqual([
        ["Teehaus Süd", true],
        ["Rösterei Nord", false],
      ]);
      await removeSupplierItem(tx, list[0]!.id);
      list = await suppliersOfVariant(tx, s.tee.variant);
      expect(list.map((i) => [i.supplierName, i.preferred])).toEqual([["Rösterei Nord", true]]);

      // Lieferant mit Bestellungen: nicht löschbar; ohne: löschbar
      await expect(deleteSupplier(tx, s.supplierId)).rejects.toThrow(/deaktivieren/);
      await deleteSupplier(tx, second);
      expect(await tx.select().from(suppliers).where(eq(suppliers.id, second))).toEqual([]);
    });
  });

  it("RLS: Lieferanten und Bestellungen anderer Firmen bleiben unsichtbar", async () => {
    const a = await setup();
    const b = await setup();
    await a.inTenant((tx) =>
      createPurchaseOrder(tx, a.tenant, {
        supplierId: a.supplierId,
        lines: [{ variantId: a.kaffee.variant, quantity: 1 }],
      }),
    );
    await b.inTenant(async (tx) => {
      expect((await listSuppliers(tx)).map((x) => x.id)).toEqual([b.supplierId]);
      expect(await tx.select().from(purchaseOrders)).toEqual([]);
      // Fremder Lieferant: nicht gefunden
      await expect(
        createPurchaseOrder(tx, b.tenant, { supplierId: a.supplierId, lines: [] }),
      ).rejects.toThrow(/nicht gefunden/);
    });
  });
});
