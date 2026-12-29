import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { createCategory, saveProduct, type ProductInput } from "./queries/catalog.js";
import {
  createSellingPlan,
  deleteSellingPlan,
  getSellingPlan,
  getSubscriptionSettings,
  listPlanAssignments,
  listSellingPlans,
  planTerms,
  planVariantChoices,
  plansForProduct,
  plansForVariant,
  saveSubscriptionSettings,
  setPlanAssignments,
  setProductSubscriptionOnly,
  updateSellingPlan,
  type SellingPlanInput,
} from "./queries/selling-plans.js";
import { createTenant } from "./queries/tenants.js";
import {
  shops,
  subscriptionContracts,
  subscriptionCycles,
  tenants,
  user,
  variants,
} from "./schema/index.js";
import { priceForDelivery } from "./subscription-rules.js";

/* Abo-Pläne (Sprint S1) gegen wawisys_test, als App-Rolle. */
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
const users: string[] = [];
let tenantA = "";
let tenantB = "";

async function makeTenant(label: string): Promise<string> {
  const id = randomUUID();
  users.push(id);
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

const coffee = (overrides: Partial<ProductInput> = {}): ProductInput => ({
  title: "Espresso",
  description: "",
  categoryId: null,
  active: true,
  options: [{ name: "Größe", values: ["250 g", "1 kg"] }],
  variants: [
    {
      optionValues: { Größe: "250 g" },
      sku: `ESP-250-${run}`,
      ean: null,
      priceGross: 1290,
      taxRate: 7,
    },
    {
      optionValues: { Größe: "1 kg" },
      sku: `ESP-1000-${run}`,
      ean: null,
      priceGross: 3990,
      taxRate: 7,
    },
  ],
  ...overrides,
});

const fourWeeks: SellingPlanInput = {
  name: "Alle 4 Wochen",
  intervalUnit: "week",
  intervalCount: 4,
  discount: { type: "percent", value: 10 },
  discountSteps: [{ from: 4, discount: { type: "percent", value: 15 } }],
  minDeliveries: null,
  maxDeliveries: null,
  setupFee: 0,
  minOrderValue: null,
  shipping: "normal",
  active: true,
};

beforeAll(async () => {
  await runMigrations(owner);
  tenantA = await makeTenant("abo-a");
  tenantB = await makeTenant("abo-b");
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenantA}, ${tenantB})`);
  for (const id of users) await owner.delete(user).where(eq(user.id, id));
  await owner.$client.end();
  await app.$client.end();
});

describe("Einstellungen → Abos", () => {
  it("ohne Zeile aus, danach gespeichert; unbekannte Aktionen fallen weg", async () => {
    const before = await withTenant(app, tenantA, (tx) => getSubscriptionSettings(tx));
    expect(before.enabled).toBe(false);
    await withTenant(app, tenantA, (tx) =>
      saveSubscriptionSettings(tx, tenantA, {
        enabled: true,
        invoiceMode: true,
        customerActions: ["skip", "pause", "hacken" as never],
        reminderDays: 5,
        outOfStock: "wait",
        retryDays: [2, 4],
        afterFailure: "cancel",
        invoiceReminderDays: 10,
        maxPauseDays: 60,
        maxRescheduleDays: 14,
      }),
    );
    const after = await withTenant(app, tenantA, (tx) => getSubscriptionSettings(tx));
    expect(after).toEqual({
      enabled: true,
      invoiceMode: true,
      customerActions: ["skip", "pause"],
      reminderDays: 5,
      outOfStock: "wait",
      retryDays: [2, 4],
      afterFailure: "cancel",
      invoiceReminderDays: 10,
      maxPauseDays: 60,
      maxRescheduleDays: 14,
    });
    const other = await withTenant(app, tenantB, (tx) => getSubscriptionSettings(tx));
    expect(other.enabled).toBe(false);
  });
});

describe("Abo-Pläne", () => {
  it("Kaffee alle 4 Wochen, 10 %, ab der 4. Lieferung 15 %", async () => {
    const { planId, productId } = await withTenant(app, tenantA, async (tx) => {
      const productId = await saveProduct(tx, tenantA, coffee());
      const planId = await createSellingPlan(tx, tenantA, fourWeeks);
      await setPlanAssignments(tx, tenantA, planId, {
        productIds: [productId],
        variantIds: [],
        categoryIds: [],
      });
      return { planId, productId };
    });
    const plans = await withTenant(app, tenantA, (tx) => plansForProduct(tx, productId));
    expect(plans).toHaveLength(1);
    expect(plans[0]!.variantIds).toBeNull();
    const terms = planTerms(plans[0]!.plan);
    expect(priceForDelivery(1290, terms, 1)).toBe(1161);
    expect(priceForDelivery(1290, terms, 4)).toBe(1096);
    const list = await withTenant(app, tenantA, (tx) => listSellingPlans(tx));
    expect(list.find((p) => p.id === planId)?.assignments).toBe(1);
  });

  it("gilt über Kategorie und einzelne Varianten, inaktive Pläne nicht", async () => {
    const { productId, small, monthly, inactive } = await withTenant(app, tenantA, async (tx) => {
      const category = await createCategory(tx, tenantA, `Tee ${run}`);
      const productId = await saveProduct(
        tx,
        tenantA,
        coffee({
          title: "Grüntee",
          categoryId: category.id,
          variants: coffee().variants.map((v) => ({ ...v, sku: `TEE-${v.sku}` })),
        }),
      );
      const [small] = await tx
        .select({ id: variants.id })
        .from(variants)
        .where(eq(variants.sku, `TEE-ESP-250-${run}`));
      const monthly = await createSellingPlan(tx, tenantA, {
        ...fourWeeks,
        name: "Monatlich",
        intervalUnit: "month",
        intervalCount: 1,
      });
      await setPlanAssignments(tx, tenantA, monthly, {
        productIds: [],
        variantIds: [],
        categoryIds: [category.id],
      });
      const sample = await createSellingPlan(tx, tenantA, { ...fourWeeks, name: "Probe" });
      await setPlanAssignments(tx, tenantA, sample, {
        productIds: [],
        variantIds: [small!.id],
        categoryIds: [],
      });
      const inactive = await createSellingPlan(tx, tenantA, {
        ...fourWeeks,
        name: "Alt",
        active: false,
      });
      await setPlanAssignments(tx, tenantA, inactive, {
        productIds: [productId],
        variantIds: [],
        categoryIds: [],
      });
      return { productId, small: small!.id, monthly, inactive };
    });
    const plans = await withTenant(app, tenantA, (tx) => plansForProduct(tx, productId));
    expect(plans.map((p) => p.plan.name)).toEqual(["Monatlich", "Probe"]);
    expect(plans[0]!.plan.id).toBe(monthly);
    expect(plans[1]!.variantIds).toEqual([small]);
    expect(plans.some((p) => p.plan.id === inactive)).toBe(false);
  });

  it("ändern, Zuordnung mit Anzeige, nur im Abo", async () => {
    const { planId, productId } = await withTenant(app, tenantA, async (tx) => {
      const productId = await saveProduct(
        tx,
        tenantA,
        coffee({
          title: "Filterkaffee",
          variants: coffee().variants.map((v) => ({ ...v, sku: `FIL-${v.sku}` })),
        }),
      );
      const planId = await createSellingPlan(tx, tenantA, fourWeeks);
      await setPlanAssignments(tx, tenantA, planId, {
        productIds: [productId, productId],
        variantIds: [],
        categoryIds: [],
      });
      await setProductSubscriptionOnly(tx, productId, true);
      await updateSellingPlan(tx, planId, {
        ...fourWeeks,
        name: "Alle 2 Wochen",
        intervalCount: 2,
      });
      return { planId, productId };
    });
    const plan = await withTenant(app, tenantA, (tx) => getSellingPlan(tx, planId));
    expect(plan).toMatchObject({ name: "Alle 2 Wochen", intervalCount: 2 });
    const targets = await withTenant(app, tenantA, (tx) => listPlanAssignments(tx, planId));
    expect(targets).toEqual([
      { kind: "product", id: productId, label: "Filterkaffee", subscriptionOnly: true },
    ]);
  });

  it("Varianten zur Auswahl; einzelne Varianten neben dem ganzen Artikel fallen weg", async () => {
    const result = await withTenant(app, tenantA, async (tx) => {
      const productId = await saveProduct(
        tx,
        tenantA,
        coffee({
          title: "Kakao",
          variants: coffee().variants.map((v) => ({ ...v, sku: `KAK-${v.sku}` })),
        }),
      );
      const single = await saveProduct(
        tx,
        tenantA,
        coffee({
          title: "Zucker",
          options: [],
          variants: [{ ...coffee().variants[0]!, optionValues: {}, sku: `ZUC-${run}` }],
        }),
      );
      const choices = await planVariantChoices(tx);
      const [small, large] = choices.get(productId)!;
      await saveSubscriptionSettings(tx, tenantA, {
        ...(await getSubscriptionSettings(tx)),
        enabled: true,
      });
      const planId = await createSellingPlan(tx, tenantA, { ...fourWeeks, name: "Kakao-Abo" });
      await setPlanAssignments(tx, tenantA, planId, {
        productIds: [],
        variantIds: [large!.id],
        categoryIds: [],
      });
      const onlyLarge = {
        small: (await plansForVariant(tx, small!.id)).some((p) => p.id === planId),
        large: (await plansForVariant(tx, large!.id)).some((p) => p.id === planId),
      };
      await setPlanAssignments(tx, tenantA, planId, {
        productIds: [productId],
        variantIds: [large!.id],
        categoryIds: [],
      });
      return {
        labels: choices.get(productId)!.map((c) => c.label),
        singleListed: choices.has(single),
        onlyLarge,
        targets: await listPlanAssignments(tx, planId),
        productId,
      };
    });
    expect(result.labels).toEqual(["250 g", "1 kg"]);
    expect(result.singleListed).toBe(false);
    expect(result.onlyLarge).toEqual({ small: false, large: true });
    expect(result.targets).toEqual([
      { kind: "product", id: result.productId, label: "Kakao", subscriptionOnly: false },
    ]);
  });

  it("Datenbank lehnt ungültige Werte ab", async () => {
    await expect(
      withTenant(app, tenantA, (tx) =>
        createSellingPlan(tx, tenantA, { ...fourWeeks, intervalCount: 0 }),
      ),
    ).rejects.toThrow();
  });
});

describe("Mandantentrennung", () => {
  it("Tenant B sieht keine Pläne von A und kann A-Artikel nicht zuordnen", async () => {
    const productOfA = await withTenant(app, tenantA, (tx) =>
      saveProduct(
        tx,
        tenantA,
        coffee({
          title: "Nur A",
          variants: coffee().variants.map((v) => ({ ...v, sku: `A-${v.sku}` })),
        }),
      ),
    );
    const plansOfB = await withTenant(app, tenantB, (tx) => listSellingPlans(tx));
    expect(plansOfB).toEqual([]);
    const planOfB = await withTenant(app, tenantB, (tx) =>
      createSellingPlan(tx, tenantB, fourWeeks),
    );
    await expect(
      withTenant(app, tenantB, (tx) =>
        setPlanAssignments(tx, tenantB, planOfB, {
          productIds: [productOfA],
          variantIds: [],
          categoryIds: [],
        }),
      ),
    ).rejects.toThrow();
    expect(await withTenant(app, tenantB, (tx) => plansForProduct(tx, productOfA))).toEqual([]);
    expect(await withTenant(app, tenantB, (tx) => getSellingPlan(tx, planOfB))).not.toBeNull();
    expect(await withTenant(app, tenantA, (tx) => getSellingPlan(tx, planOfB))).toBeNull();
  });
});

describe("Kundenabos (Datenmodell)", () => {
  it("Plan löschen behält das Abo; jede Lieferung nur einmal", async () => {
    const { contractId, planId } = await withTenant(app, tenantA, async (tx) => {
      const [shop] = await tx.select({ id: shops.id }).from(shops).limit(1);
      const planId = await createSellingPlan(tx, tenantA, { ...fourWeeks, name: "Wird gelöscht" });
      const plan = (await getSellingPlan(tx, planId))!;
      const address = {
        name: "Erika Mustermann",
        street: "Heidestraße 17",
        postalCode: "51147",
        city: "Köln",
        country: "DE",
      };
      const [contract] = await tx
        .insert(subscriptionContracts)
        .values({
          tenantId: tenantA,
          shopId: shop!.id,
          number: 1,
          email: "erika@example.com",
          sellingPlanId: planId,
          terms: planTerms(plan),
          paymentMode: "charge",
          shippingAddress: address,
          billingAddress: address,
          startedAt: new Date(),
        })
        .returning({ id: subscriptionContracts.id });
      await tx
        .insert(subscriptionCycles)
        .values({ tenantId: tenantA, contractId: contract!.id, cycle: 1, dueAt: new Date() });
      return { contractId: contract!.id, planId };
    });
    await expect(
      withTenant(app, tenantA, (tx) =>
        tx
          .insert(subscriptionCycles)
          .values({ tenantId: tenantA, contractId, cycle: 1, dueAt: new Date() }),
      ),
    ).rejects.toThrow();
    await withTenant(app, tenantA, (tx) => deleteSellingPlan(tx, planId));
    const [after] = await withTenant(app, tenantA, (tx) =>
      tx.select().from(subscriptionContracts).where(eq(subscriptionContracts.id, contractId)),
    );
    expect(after?.sellingPlanId).toBeNull();
    expect(after?.terms.name).toBe("Wird gelöscht");
    const seenByB = await withTenant(app, tenantB, (tx) =>
      tx.select().from(subscriptionContracts).where(eq(subscriptionContracts.id, contractId)),
    );
    expect(seenByB).toEqual([]);
  });
});
