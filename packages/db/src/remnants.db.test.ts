import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, berlinToday } from "./batch-rules.js";
import { STANDARD_REMNANT_TEXTS, STANDARD_TEXTS } from "./automation-rules.js";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  advanceRuns,
  approveRun,
  listAutomationLog,
  prepareRun,
  prepareRuns,
  type WriteTexts,
} from "./queries/automations.js";
import { activeCampaign, latestCampaign } from "./queries/campaigns.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  applyRemnant,
  excludedRemnants,
  remnantCandidates,
  remnantNotes,
  restoreRemnant,
  setProductRemnant,
  setRemnantExcluded,
  variantPrices,
} from "./queries/remnants.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import {
  automationRuns,
  priceHistory,
  productImages,
  stockMovements,
  products,
  tenants,
  user,
  variants,
} from "./schema/index.js";

/* Restbestand im KI Automat: Preissenkung vom Tiefstpreis, Vorrang MHD, Banner, Ende, Zurücknehmen */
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
const today = berlinToday();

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

const standard: WriteTexts = async (input) => ({
  texts: input.kind === "remnant" ? STANDARD_REMNANT_TEXTS : STANDARD_TEXTS,
  source: "standard",
  note: "KI aus",
  ms: null,
});

/** Firma mit einem Restbestand (10,00 €, vor 10 Tagen 9,00 €, 12 Stück) und optional MHD-Keksen */
async function setup({ mhd = false } = {}) {
  const userId = randomUUID();
  const label = `rest-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const product = async (title: string, sku: string, price: number) =>
    inTenant(async (tx) => {
      const id = await saveProduct(tx, tenant, {
        title,
        description: `${title} – letzte Stück.`,
        categoryId: null,
        active: true,
        options: [],
        variants: [{ optionValues: {}, sku, ean: null, priceGross: price, taxRate: 19 }],
      });
      await tx.insert(productImages).values({
        tenantId: tenant,
        productId: id,
        basePath: `test/${run}`,
        widths: [320],
        width: 320,
        height: 320,
      });
      return { productId: id, variant: (await getProduct(tx, id))!.variants[0]!.id };
    });
  const rest = await product("Mähroboter-Messer", `M-${label}-${run}`, 1000);
  await inTenant(async (tx) => {
    await tx
      .update(products)
      .set({ remnant: true, remnantPercent: 30 })
      .where(eq(products.id, rest.productId));
    await bookStock(tx, tenant, { variantId: rest.variant, quantity: 12, reason: "receipt" });
  });
  // Preisverlauf: vor 10 Tagen 9,00 € (die App darf den Verlauf nicht schreiben)
  await owner.insert(priceHistory).values({
    tenantId: tenant,
    variantId: rest.variant,
    priceGross: 900,
    validFrom: new Date(Date.now() - 10 * 86_400_000),
  });
  if (mhd) {
    const keks = await product("Butterkekse", `K-${label}-${run}`, 349);
    await inTenant((tx) =>
      bookStock(tx, tenant, {
        variantId: keks.variant,
        quantity: 150,
        reason: "receipt",
        batch: { number: "A-KURZ", bestBefore: addDays(today, 40) },
      }),
    );
  }
  return { tenant, inTenant, userId, product, ...rest };
}

const price = async (s: Awaited<ReturnType<typeof setup>>) =>
  (await s.inTenant((tx) => variantPrices(tx, s.productId)))[s.variant];

describe("Restbestand im KI Automat", () => {
  it("Kandidat: Rabatt vom Tiefstpreis der letzten 30 Tage, nicht vom aktuellen Preis", async () => {
    const s = await setup();
    const [c] = await s.inTenant((tx) => remnantCandidates(tx));
    expect(c).toMatchObject({
      productId: s.productId,
      percent: 30,
      currentPrice: 1000,
      reference: 900,
      newPrice: 630,
      stock: 12,
    });
  });

  it("ohne MHD-Charge: Vorschlag, Freigabe, Preis sinkt dauerhaft, Banner eine Woche", async () => {
    const s = await setup();
    // Je Woche ein MHD-Lauf (hier ohne Charge ausgelassen) und ein Restposten (Sprint M15)
    const runs = await prepareRuns(app, s.tenant, standard, { force: true, userId: s.userId });
    expect(runs.map((r) => [r.kind, r.status])).toEqual([
      ["mhd", "skipped"],
      ["remnant", "awaiting_approval"],
    ]);
    const prepared = runs[1]!;
    expect(prepared).toMatchObject({
      status: "awaiting_approval",
      kind: "remnant",
      variantId: s.variant,
      batchId: null,
    });
    expect(prepared!.decision).toMatchObject({
      percent: 30,
      offerPrice: 630,
      listPrice: 900,
      bestBefore: null,
      quantity: 12,
    });
    expect(prepared!.texts).toEqual(STANDARD_REMNANT_TEXTS);
    const draft = await s.inTenant((tx) => latestCampaign(tx));
    expect(draft).toMatchObject({
      live: false,
      content: { percent: 30, offerPrice: 630, listPrice: 900, bestBefore: null },
    });
    // Vor der Freigabe ändert sich kein Preis
    await s.inTenant((tx) =>
      advanceRuns(tx, s.tenant, new Date(prepared!.liveAt!.getTime() + 60_000)),
    );
    expect(await price(s)).toBe(1000);

    await s.inTenant((tx) => approveRun(tx, s.tenant, prepared!.id, s.userId));
    await s.inTenant((tx) => advanceRuns(tx, s.tenant, prepared!.liveAt!));
    const [live] = await s.inTenant((tx) =>
      tx.select().from(automationRuns).where(eq(automationRuns.id, prepared!.id)),
    );
    expect(live).toMatchObject({ status: "live" });
    expect(live!.decision!.previousPrices).toEqual({ [s.variant]: 1000 });
    expect(await price(s)).toBe(630);
    const [p] = await s.inTenant((tx) =>
      tx.select().from(products).where(eq(products.id, s.productId)),
    );
    expect(p!.remnantReducedAt).not.toBeNull();
    expect(await s.inTenant((tx) => activeCampaign(tx))).toMatchObject({
      live: true,
      content: { percent: 30, offerPrice: 630, listPrice: 900, bestBefore: null },
    });
    // Hinweis im Shop: Tiefstpreis vor der Senkung
    const notes = await s.inTenant((tx) =>
      remnantNotes(tx, p!.remnantReducedAt!, [{ id: s.variant, price: 630 }]),
    );
    expect(notes.get(s.variant)).toEqual({ reference: 900, percent: 30 });
    // Nur einmal je Artikel
    expect(await s.inTenant((tx) => remnantCandidates(tx))).toEqual([]);

    // Woche vorbei: Lauf beendet, Banner weg, Preis bleibt
    const after = new Date(`${addDays(live!.decision!.lastSaleDay, 1)}T12:00:00Z`);
    await s.inTenant((tx) => advanceRuns(tx, s.tenant, after));
    const [ended] = await s.inTenant((tx) =>
      tx.select().from(automationRuns).where(eq(automationRuns.id, prepared!.id)),
    );
    expect(ended).toMatchObject({ status: "ended", result: { sold: 0, rest: 12 } });
    expect(await price(s)).toBe(630);
    const log = (await s.inTenant((tx) => listAutomationLog(tx))).map((l) => l.message).reverse();
    expect(log).toEqual([
      "Testlauf gestartet",
      "Keine Charge mit MHD im Shop – kein MHD-Angebot diese Woche",
      expect.stringMatching(
        /^Vorschlag Restposten \(Haken am Artikel\): Mähroboter-Messer, 12 Stück, Preis dauerhaft 6,30\s€ statt 9,00\s€/,
      ),
      "Freigegeben",
      expect.stringMatching(/^Live: Preis von Mähroboter-Messer dauerhaft gesenkt auf 6,30\s€/),
      expect.stringMatching(
        /^Werbewoche für den Restbestand beendet \(Woche vorbei\), der Preis bleibt gesenkt/,
      ),
    ]);
  });

  it("MHD-Angebot und Restposten in derselben Woche (Sprint M15)", async () => {
    const s = await setup({ mhd: true });
    const runs = await prepareRuns(app, s.tenant, standard, { force: true });
    expect(runs.map((r) => [r.kind, r.status])).toEqual([
      ["mhd", "awaiting_approval"],
      ["remnant", "awaiting_approval"],
    ]);
    expect(runs[0]!.batchId).not.toBeNull();
    expect(runs[1]).toMatchObject({ variantId: s.variant, batchId: null });
    expect(runs[1]!.decision).toMatchObject({ source: "flag", reason: "Haken am Artikel" });
    // prepareRun gibt weiter den ersten Lauf zurück – das MHD-Angebot
    await expect(prepareRun(app, s.tenant, standard, { force: true })).rejects.toThrow(
      /schon beide Läufe/,
    );
  });

  it("Zurücknehmen: alter Preis, außer jemand hat ihn inzwischen geändert", async () => {
    const s = await setup();
    const previous = await s.inTenant((tx) => applyRemnant(tx, s.productId, 30));
    expect(await price(s)).toBe(630);
    await expect(s.inTenant((tx) => applyRemnant(tx, s.productId, 30))).rejects.toThrow(
      /schon gesenkt/,
    );
    const reduced = await s.inTenant((tx) => variantPrices(tx, s.productId));
    await s.inTenant((tx) => restoreRemnant(tx, s.productId, previous, reduced));
    expect(await price(s)).toBe(1000);
    expect(await s.inTenant((tx) => remnantCandidates(tx))).toHaveLength(1);
    // Von Hand geändert → bleibt
    await s.inTenant((tx) => applyRemnant(tx, s.productId, 30));
    await s.inTenant((tx) =>
      tx.update(variants).set({ priceGross: 777 }).where(eq(variants.id, s.variant)),
    );
    await s.inTenant((tx) => restoreRemnant(tx, s.productId, previous, reduced));
    expect(await price(s)).toBe(777);
  });

  it("Prozent nur 1 bis 90", async () => {
    const s = await setup();
    await expect(
      s.inTenant((tx) =>
        tx.update(products).set({ remnantPercent: 95 }).where(eq(products.id, s.productId)),
      ),
    ).rejects.toThrow();
  });
});

describe("Restposten automatisch finden (Sprint M15)", () => {
  const auto = { days: 90, months: 6, percent: 25 };
  const DAY = 86_400_000;

  /** Lagerbuchungen eines Artikels vordatieren (die App darf das Journal nicht ändern) */
  const age = (variantId: string, reason: "receipt" | "sale", days: number) =>
    owner
      .update(stockMovements)
      .set({ createdAt: new Date(Date.now() - days * DAY) })
      .where(
        sql`${stockMovements.variantId} = ${variantId} and ${stockMovements.reason} = ${reason}`,
      );

  async function shop() {
    const s = await setup();
    // Seit 200 Tagen im Lager, nie verkauft, 30 × 20,00 €
    const cable = await s.product("Altes Kabel", `KAB-${s.tenant.slice(0, 6)}`, 2000);
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, { variantId: cable.variant, quantity: 30, reason: "receipt" }),
    );
    await age(cable.variant, "receipt", 200);
    // Seit 300 Tagen im Lager, ein Verkauf vor 20 Tagen: 39 Stück reichen über 100 Monate
    const battery = await s.product("Akku", `AKK-${s.tenant.slice(0, 6)}`, 5000);
    await s.inTenant(async (tx) => {
      await bookStock(tx, s.tenant, {
        variantId: battery.variant,
        quantity: 40,
        reason: "receipt",
      });
      await bookStock(tx, s.tenant, { variantId: battery.variant, quantity: -1, reason: "sale" });
    });
    await age(battery.variant, "receipt", 300);
    await age(battery.variant, "sale", 20);
    // Neu im Lager: kein Ladenhüter
    const fresh = await s.product("Neuheit", `NEU-${s.tenant.slice(0, 6)}`, 1000);
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, { variantId: fresh.variant, quantity: 50, reason: "receipt" }),
    );
    return { ...s, cable, battery, fresh };
  }

  it("Haken zuerst, dann Ladenhüter nach gebundenem Warenwert, mit Grund", async () => {
    const s = await shop();
    const list = await s.inTenant((tx) => remnantCandidates(tx, new Date(), { auto }));
    expect(
      list.map((c) => [c.productTitle, c.source, c.reason, c.percent, c.stock, c.rank]),
    ).toEqual([
      ["Mähroboter-Messer", "flag", "Haken am Artikel", 30, 12, 12_000],
      ["Akku", "auto", "Bestand reicht über 100 Monate", 25, 39, 195_000],
      ["Altes Kabel", "auto", "seit 200 Tagen im Lager, noch nie verkauft", 25, 30, 60_000],
    ]);
    // Ohne Erkennung nur der Haken
    expect((await s.inTenant((tx) => remnantCandidates(tx))).map((c) => c.productTitle)).toEqual([
      "Mähroboter-Messer",
    ]);
  });

  it("„Nie als Restposten“ nimmt den Artikel heraus – und schließt den Haken aus", async () => {
    const s = await shop();
    await s.inTenant((tx) => setRemnantExcluded(tx, s.cable.productId, true));
    const list = await s.inTenant((tx) => remnantCandidates(tx, new Date(), { auto }));
    expect(list.map((c) => c.productTitle)).not.toContain("Altes Kabel");
    expect(await s.inTenant((tx) => excludedRemnants(tx))).toEqual([
      { productId: s.cable.productId, title: "Altes Kabel" },
    ]);
    await expect(s.inTenant((tx) => applyRemnant(tx, s.cable.productId, 25))).rejects.toThrow(
      /Nie als Restposten/,
    );
    await expect(
      s.inTenant((tx) => setProductRemnant(tx, s.productId, true, 30, true)),
    ).rejects.toThrow(/nicht beides/);
    // Ein Haken am Messer bleibt vom Ausschluss anderer Artikel unberührt
    expect(list[0]!.productTitle).toBe("Mähroboter-Messer");
  });

  it("Senkung eines gefundenen Ladenhüters setzt den Haken, Zurücknehmen nimmt ihn wieder", async () => {
    const s = await shop();
    const previous = await s.inTenant((tx) => applyRemnant(tx, s.cable.productId, 25));
    const flagged = async () =>
      (
        await s.inTenant((tx) =>
          tx.select().from(products).where(eq(products.id, s.cable.productId)),
        )
      )[0]!.remnant;
    expect(await flagged()).toBe(true);
    const reduced = await s.inTenant((tx) => variantPrices(tx, s.cable.productId));
    await s.inTenant((tx) =>
      restoreRemnant(tx, s.cable.productId, previous, reduced, { unflag: true }),
    );
    expect(await flagged()).toBe(false);
  });

  it("Wochenlauf nimmt den Ladenhüter, wenn kein Artikel einen Haken hat", async () => {
    const s = await shop();
    await s.inTenant((tx) =>
      tx.update(products).set({ remnant: false }).where(eq(products.id, s.productId)),
    );
    const runs = await prepareRuns(app, s.tenant, standard, { force: true });
    const remnant = runs.find((r) => r.kind === "remnant");
    expect(remnant!.decision).toMatchObject({
      source: "auto",
      reason: "Bestand reicht über 100 Monate",
      // Vorgabe aus den Einstellungen: 30 %
      percent: 30,
      productTitle: "Akku",
    });
    const log = (await s.inTenant((tx) => listAutomationLog(tx))).map((l) => l.message);
    expect(log[0]).toMatch(
      /^Vorschlag Restposten \(gefunden: Bestand reicht über 100 Monate\): Akku, 39 Stück/,
    );
  });
});
