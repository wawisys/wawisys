import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, berlinToday, formatBestBefore } from "./batch-rules.js";
import {
  berlinAt,
  dayInWeek,
  DEFAULT_MHD_WEEKLY,
  STANDARD_REMNANT_TEXTS,
  STANDARD_TEXTS,
  type ShopCheckItem,
} from "./automation-rules.js";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { automationTick, type CheckShop } from "./queries/automat-week.js";
import {
  approveRun,
  AutomationError,
  createManualRun,
  listAutomationLog,
  otherBatch,
  prepareRun,
  rescheduleRun,
  saveAutomation,
  type WriteTexts,
} from "./queries/automations.js";
import { activeCampaigns, automatOverview, setCampaignBanner } from "./queries/campaigns.js";
import { mediaUsage } from "./queries/media.js";
import { addOfferToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { saveMailServer, saveMailServerChecks } from "./queries/mail-servers.js";
import { offerMailFor } from "./queries/offer-mail.js";
import { getOffer } from "./queries/offers.js";
import { placeOrder } from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import {
  automationRuns,
  campaigns,
  mailServers,
  newsletterCampaigns,
  newsletterSubscribers,
  productImages,
  products,
  shops,
  stockBatches,
  tenants,
  user,
  variants,
} from "./schema/index.js";

/*
 * KI Automat Sprint 6: drei Wochen mit simulierter Uhr – normales Angebot mit Mail und Ergebnis,
 * Ausverkauf am zweiten Tag (KI und Mailserver fallen aus), Woche ohne Charge. Dazu: Prüfung der
 * Shopseite scheitert → zurückgenommen; „Andere Charge“.
 *
 * Der Takt bekommt die Uhr als Parameter. Warenkorb und Bestellung rechnen mit dem echten Datum –
 * darum beginnt die Simulation in der laufenden Woche, so liegen die Angebote auch „heute“ im
 * Zeitraum.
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
/** Mittwoch der laufenden Woche – Woche 1 der Simulation */
const base = dayInWeek(berlinToday(), 3);
/** Simulierte Uhr: Wochentag/Stunde in Woche 1, 2 oder 3 (Berlin) */
const at = (week: number, weekday: number, hour: number, minute = 0) =>
  new Date(berlinAt(addDays(base, (week - 1) * 7), weekday, hour).getTime() + minute * 60_000);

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

/** Firma, vollautomatisch, eine Charge MHD in 40 Tagen ab Woche 1 (Standard) plus frische Ware */
async function setup({
  mode = "auto" as "auto" | "approval",
  batches = [["W-KURZ", 50, 40]] as [string, number, number][],
} = {}) {
  const userId = randomUUID();
  const label = `woche-${created.length}`;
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
        { optionValues: {}, sku: `W-${label}-${run}`, ean: null, priceGross: 349, taxRate: 7 },
      ],
    });
    return { productId: id, variant: (await getProduct(tx, id))!.variants[0]!.id };
  });
  await inTenant((tx) =>
    tx.insert(productImages).values({
      tenantId: tenant,
      productId,
      basePath: `test/${run}`,
      widths: [320],
      width: 320,
      height: 320,
    }),
  );
  for (const [number, quantity, days] of [...batches, ["W-FRISCH", 20, 300] as const])
    await inTenant((tx) =>
      bookStock(tx, tenant, {
        variantId: variant,
        quantity,
        reason: "receipt",
        batch: { number, bestBefore: addDays(base, days) },
      }),
    );
  await inTenant((tx) =>
    saveAutomation(tx, tenant, { enabled: true, mode, config: DEFAULT_MHD_WEEKLY }, userId),
  );
  await inTenant(async (tx) => {
    await saveMailServer(
      tx,
      tenant,
      {
        host: "smtp.example.com",
        port: 587,
        username: "angebote@example.com",
        fromName: "Kekshaus",
        fromAddress: "angebote@example.com",
        dkimSelector: "s1",
        perHour: 100,
        passwordEncrypted: "versiegelt",
      },
      userId,
    );
    const ok = { ok: true, message: "ok" };
    await saveMailServerChecks(tx, { smtp: ok, testMail: ok, spf: ok, dkim: ok, dmarc: ok });
    await tx.insert(newsletterSubscribers).values(
      ["a@example.com", "b@example.com"].map((email) => ({
        tenantId: tenant,
        email,
        status: "subscribed",
        consentText: "Ja",
        unsubscribeToken: randomUUID(),
      })),
    );
  });
  return { tenant, inTenant, shopId: shop!.id, variant, userId };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const standard: WriteTexts = async () => ({
  texts: STANDARD_TEXTS,
  source: "standard",
  note: "KI aus",
  ms: null,
});
/** Ausfall der KI: der Automat schreibt mit dem Standardtext weiter */
const aiDown: WriteTexts = async () => ({
  texts: STANDARD_TEXTS,
  source: "standard",
  note: "KI nicht erreichbar",
  ms: null,
});

const passing: CheckShop = async () =>
  (["page", "price", "note", "buy", "banner"] as const).map((key) => ({
    key,
    ok: true,
    message: "ok",
  }));

const tick = (s: Setup, now: Date, check: CheckShop = passing, texts = standard) =>
  automationTick(app, s.tenant, texts, check, now);

const runs = (s: Setup) =>
  s.inTenant((tx) => tx.select().from(automationRuns).orderBy(automationRuns.periodKey));

const logOf = async (s: Setup) =>
  (await s.inTenant((tx) => listAutomationLog(tx))).map((l) => l.message).reverse();

async function buyOffer(s: Setup, offerId: string, quantity: number) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addOfferToCart(tx, s.tenant, cartId, offerId, quantity);
    return placeOrder(tx, {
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

const mailOf = async (s: Setup, runId: string) => {
  const [c] = await s.inTenant((tx) =>
    tx.select({ id: campaigns.id }).from(campaigns).where(eq(campaigns.runId, runId)),
  );
  return s.inTenant((tx) => offerMailFor(tx, c!.id));
};

describe("Wochenlauf über drei Wochen (simulierte Uhr)", () => {
  it("Woche 1 normal, Woche 2 ausverkauft am zweiten Tag, Woche 3 ohne Charge", async () => {
    const s = await setup();

    // Woche 1: Mittwoch 8 Uhr vorbereitet (vollautomatisch freigegeben)
    await tick(s, at(1, 3, 7));
    expect(await runs(s)).toHaveLength(0);
    await tick(s, at(1, 3, 8));
    const [w1] = await runs(s);
    expect(w1).toMatchObject({ status: "approved" });
    expect(w1!.liveAt!.toISOString()).toBe(at(1, 4, 8).toISOString());

    // Donnerstag 8 Uhr: live, Shopseite geprüft, Mail erst ab 10 Uhr
    await tick(s, at(1, 4, 8));
    let [live1] = await runs(s);
    expect(live1).toMatchObject({ status: "live", checkStatus: "passed", mailStatus: null });
    expect(live1!.mailAt!.toISOString()).toBe(at(1, 4, 10).toISOString());
    const offer1 = await s.inTenant((tx) => getOffer(tx, live1!.batchOfferId!));
    // Wochenangebot: endet am Mittwoch der nächsten Woche
    expect(offer1!.endsOn).toBe(addDays(base, 7));
    await tick(s, at(1, 4, 9));
    expect(await mailOf(s, live1!.id)).toBeNull();
    await tick(s, at(1, 4, 10));
    [live1] = await runs(s);
    expect(live1!.mailStatus).toBe("started");
    expect(await mailOf(s, live1!.id)).toMatchObject({ status: "sending", stats: { queued: 2 } });

    // Verkauf und eine Abmeldung nach der Mail
    await buyOffer(s, offer1!.id, 3);
    await s.inTenant((tx) =>
      tx
        .update(newsletterSubscribers)
        .set({ status: "unsubscribed", unsubscribedAt: at(1, 5, 12) })
        .where(eq(newsletterSubscribers.email, "b@example.com")),
    );

    // Woche 2: Mittwoch vorbereitet (KI fällt aus → Standardtext), Woche 1 läuft noch
    await tick(s, at(2, 3, 8), passing, aiDown);
    let all = await runs(s);
    expect(
      all.map((r) => r.status),
      JSON.stringify(all[1]?.candidates),
    ).toEqual(["live", "approved"]);
    // Mailserver fällt aus (nicht mehr geprüft) – ohne ihn keine Angebotsmail
    await s.inTenant((tx) => tx.update(mailServers).set({ verifiedAt: null }));

    // Donnerstag: Woche 1 endet mit Ergebnis, Woche 2 geht live
    await tick(s, at(2, 4, 8));
    all = await runs(s);
    expect(all[0]).toMatchObject({
      status: "ended",
      result: { sold: 3, revenue: 3 * 279, rest: 47, unsubscribes: 1 },
    });
    expect(all[1]).toMatchObject({ status: "live", checkStatus: "passed" });
    await tick(s, at(2, 4, 10));
    expect((await runs(s))[1]!.mailStatus).toBe("skipped");

    // Freitag (zweiter Tag): alles verkauft → beim nächsten Takt beendet, ausverkauft
    const offer2 = (await runs(s))[1]!.batchOfferId!;
    await buyOffer(s, offer2, 100);
    await tick(s, at(2, 5, 9));
    all = await runs(s);
    expect(all[1]).toMatchObject({
      status: "ended",
      result: { sold: 47, rest: 0, unsubscribes: null },
    });

    // Woche 3: keine passende Charge mehr – übersprungen, kein Banner, keine Mail
    await tick(s, at(3, 3, 8));
    await tick(s, at(3, 4, 10));
    all = await runs(s);
    expect(all[2]).toMatchObject({ status: "skipped", batchId: null, mailStatus: null });

    const log = await logOf(s);
    for (const text of [
      /^Vorschlag: Butterkekse, Charge W-KURZ .*Vollautomatisch freigegeben\.$/,
      "Shopseite geprüft: Preis, Hinweis, Kauf möglich, Banner mit Link",
      "Angebotsmail gestartet: 2 Empfänger",
      /Standardtext \(KI nicht erreichbar\)/,
      /^Angebot beendet \(abgelaufen\)\. Ergebnis: 3 Stück verkauft, 8,37\s€ Umsatz, Rest 47 Stück, 1 Abmeldung$/,
      /^Keine Angebotsmail: Erst den eigenen Mailserver/,
      /^Angebot beendet \(ausverkauft\)\. Ergebnis: 47 Stück verkauft/,
      /^Keine passende Charge/,
    ])
      expect(
        log.some((l) => (typeof text === "string" ? l === text : text.test(l))),
        String(text),
      ).toBe(true);
  });

  it("Prüfung der Shopseite scheitert dreimal: Angebot und Banner zurück, keine Mail, Meldung", async () => {
    const s = await setup();
    const broken: CheckShop = async () =>
      [
        { key: "page", ok: true, message: "ok" },
        { key: "price", ok: false, message: "Erwartet 2,79 €, nicht gefunden." },
      ] satisfies ShopCheckItem[];
    await tick(s, at(1, 3, 8));
    expect(await tick(s, at(1, 4, 8), broken)).toEqual([]);
    expect((await runs(s))[0]).toMatchObject({
      status: "live",
      checkStatus: null,
      checkAttempts: 1,
    });
    // Abruf wirft (Shop nicht erreichbar) – zählt auch als Versuch
    await tick(s, at(1, 4, 8, 5), async () => {
      throw new Error("ECONNREFUSED");
    });
    const alerts = await tick(s, at(1, 4, 8, 10), broken);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.text).toContain("Angebotspreis: Erwartet 2,79 €");
    const [failed] = await runs(s);
    expect(failed).toMatchObject({
      status: "failed",
      checkStatus: "failed",
      mailStatus: "skipped",
    });
    const offer = await s.inTenant((tx) => getOffer(tx, failed!.batchOfferId!));
    expect(offer).toMatchObject({ active: false, endReason: "manual" });
    await tick(s, at(1, 4, 10));
    expect(await mailOf(s, failed!.id)).toBeNull();
    const log = await logOf(s);
    expect(log).toContainEqual(
      expect.stringMatching(/^Prüfung der Shopseite \(Versuch 2 von 3\).*ECONNREFUSED/),
    );
    expect(log).toContainEqual(
      expect.stringMatching(
        /^Prüfung der Shopseite nicht bestanden – Angebot und Banner zurückgenommen, keine Mail\./,
      ),
    );
  });

  it("Andere Charge: nächstbeste Charge, dann keine mehr; nach der Freigabe nicht mehr", async () => {
    const s = await setup({
      mode: "approval",
      batches: [
        ["A-1", 80, 40],
        ["A-2", 30, 50],
      ],
    });
    const prepared = await prepareRun(app, s.tenant, standard, { force: true, userId: s.userId });
    expect(prepared).toMatchObject({ status: "awaiting_approval" });
    const first = prepared!.batchId;
    const { run: swapped } = await otherBatch(app, s.tenant, prepared!.id, standard, {
      userId: s.userId,
    });
    expect(swapped.batchId).not.toBe(first);
    expect(swapped.excludedBatchIds).toEqual([first]);
    expect(swapped.status).toBe("awaiting_approval");
    expect((await logOf(s)).at(-1)).toMatch(/^Andere Charge: Butterkekse, Charge A-/);
    await expect(otherBatch(app, s.tenant, prepared!.id, standard)).rejects.toThrow(
      /Keine weitere passende Charge/,
    );
    await s.inTenant((tx) => approveRun(tx, s.tenant, prepared!.id, s.userId));
    await expect(otherBatch(app, s.tenant, prepared!.id, standard)).rejects.toThrow(
      AutomationError,
    );
  });
});

describe("MHD-Angebot und Restposten in einer Woche (Sprint M15)", () => {
  /** Restposten mit Haken: 8 Stück Mähroboter-Messer zu 10,00 € */
  async function withRemnant(s: Setup) {
    await s.inTenant(async (tx) => {
      const id = await saveProduct(tx, s.tenant, {
        title: "Mähroboter-Messer",
        description: "Letzte Stück.",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `R-${s.tenant.slice(0, 8)}`,
            ean: null,
            priceGross: 1000,
            taxRate: 19,
          },
        ],
      });
      await tx.update(products).set({ remnant: true }).where(eq(products.id, id));
      await tx.insert(productImages).values({
        tenantId: s.tenant,
        productId: id,
        basePath: `test/${run}`,
        widths: [320],
        width: 320,
        height: 320,
      });
      const variant = (await getProduct(tx, id))!.variants[0]!.id;
      await bookStock(tx, s.tenant, { variantId: variant, quantity: 8, reason: "receipt" });
    });
  }
  const texts: WriteTexts = async (input) => ({
    texts: input.kind === "remnant" ? STANDARD_REMNANT_TEXTS : STANDARD_TEXTS,
    source: "standard",
    note: "KI aus",
    ms: null,
  });

  it("zwei Läufe, beide live und geprüft, eine gemeinsame Angebotsmail", async () => {
    const s = await setup();
    await withRemnant(s);
    await tick(s, at(1, 3, 8), passing, texts);
    let all = await runs(s);
    expect(all.map((r) => [r.kind, r.status]).sort()).toEqual([
      ["mhd", "approved"],
      ["remnant", "approved"],
    ]);
    // Ein zweiter Takt in derselben Woche legt nichts nach
    await tick(s, at(1, 3, 9), passing, texts);
    expect(await runs(s)).toHaveLength(2);

    // Donnerstag: beide live; die Prüfung des Restpostens scheitert zweimal → die Mail wartet
    const remnantDown: CheckShop = async (target) =>
      target.productTitle === "Mähroboter-Messer"
        ? [{ key: "page", ok: false, message: "Seite nicht erreichbar" }]
        : passing(target);
    await tick(s, at(1, 4, 8), remnantDown, texts);
    await tick(s, at(1, 4, 10), remnantDown, texts);
    all = await runs(s);
    const mhd = all.find((r) => r.kind === "mhd")!;
    const remnant = all.find((r) => r.kind === "remnant")!;
    expect([mhd.checkStatus, remnant.checkStatus]).toEqual(["passed", null]);
    expect([mhd.mailStatus, remnant.mailStatus]).toEqual([null, null]);

    // Nächster Takt: Restposten geprüft → eine Mail mit beiden Angeboten
    await tick(s, at(1, 4, 11), passing, texts);
    all = await runs(s);
    expect(all.map((r) => r.mailStatus)).toEqual(["started", "started"]);
    expect(all.map((r) => r.checkStatus)).toEqual(["passed", "passed"]);
    const mails = await s.inTenant((tx) =>
      tx
        .select()
        .from(newsletterCampaigns)
        .where(sql`automation_campaign_id is not null`),
    );
    expect(mails).toHaveLength(1);
    expect(await mailOf(s, mhd.id)).toMatchObject({ stats: { queued: 2 } });
    expect(mails[0]!.body).toContain("## Butterkekse");
    expect(mails[0]!.body).toContain("Mähroboter-Messer");
    expect(mails[0]!.body).toMatch(/\[Zum Restposten\]\(\/produkt\//);
  });
});

describe("Termin von Hand und fertiges Banner (Sprint M16)", () => {
  it("verschobener Lauf verfällt nicht, startet zum eigenen Termin, endet zum eigenen Ende", async () => {
    const s = await setup({ mode: "approval" });
    await tick(s, at(1, 3, 8));
    const [first] = await runs(s);
    expect(first!.status).toBe("awaiting_approval");
    // Ende vor dem Start und zu lang gehen nicht
    await expect(
      s.inTenant((tx) =>
        rescheduleRun(
          tx,
          s.tenant,
          first!.id,
          { liveDay: addDays(base, 9), liveHour: 10, endsOn: addDays(base, 8) },
          s.userId,
          at(1, 3, 9),
        ),
      ),
    ).rejects.toThrow("Das Ende liegt vor dem Start.");
    await expect(
      s.inTenant((tx) =>
        rescheduleRun(
          tx,
          s.tenant,
          first!.id,
          { liveDay: addDays(base, 9), liveHour: 10, endsOn: addDays(base, 39) },
          s.userId,
          at(1, 3, 9),
        ),
      ),
    ).rejects.toThrow("höchstens 4 Wochen");
    // Freitag der nächsten Woche, 10 Uhr, bis Montag danach
    const moved = await s.inTenant((tx) =>
      rescheduleRun(
        tx,
        s.tenant,
        first!.id,
        { liveDay: addDays(base, 9), liveHour: 10, endsOn: addDays(base, 12) },
        s.userId,
        at(1, 3, 9),
      ),
    );
    expect(moved.liveAt?.getTime()).toBe(at(2, 5, 10).getTime());
    expect(moved.decision?.endsOn).toBe(addDays(base, 12));
    await s.inTenant((tx) => approveRun(tx, s.tenant, first!.id, s.userId));

    // Donnerstag der Woche 1: der Wochenplan startet ihn nicht
    await tick(s, at(1, 4, 9));
    // Woche 2: kein Verfall am Wochenwechsel; der neue Wochenlauf nimmt die Charge nicht noch einmal
    await tick(s, at(2, 3, 9));
    const week2 = await runs(s);
    expect(week2.find((r) => r.id === first!.id)!.status).toBe("approved");
    const second = week2.find((r) => r.id !== first!.id && r.kind === "mhd");
    expect(second?.batchId ?? null).not.toBe(first!.batchId);
    expect(second?.candidates.some((c) => c.batchId === first!.batchId)).toBe(false);

    // Freitag 10 Uhr: live, Angebot bis zum eigenen Ende, Mail im Abstand des Wochenplans (2 Std.)
    await tick(s, at(2, 5, 10, 1));
    const live = (await runs(s)).find((r) => r.id === first!.id)!;
    expect(live.status).toBe("live");
    expect(live.mailAt?.getTime()).toBe(at(2, 5, 12).getTime());
    const offer = await s.inTenant((tx) => getOffer(tx, live.batchOfferId!, addDays(base, 9)));
    expect(offer?.endsOn).toBe(addDays(base, 12));
    expect(await logOf(s)).toContain(
      `Termin geändert: live ab ${formatBestBefore(addDays(base, 9))} um 10 Uhr, Ende ${formatBestBefore(addDays(base, 12))}`,
    );

    // Übersicht: live, nichts geplant
    const overview = await s.inTenant((tx) => automatOverview(tx));
    expect(overview.live.map((r) => r.run.id)).toEqual([first!.id]);
    expect(overview.live[0]!.picture?.basePath).toBe(`test/${run}`);
    expect(overview.planned).toEqual([]);
    // „Rabattaktionen“ zeigt nur befristete Rabatte, kein MHD-Angebot
    const sales = await s.inTenant((tx) => automatOverview(tx, { kind: "sale" }));
    expect([...sales.live, ...sales.planned, ...sales.recent]).toEqual([]);

    // Fertiges Banner: ohne Alternativtext nicht, sonst im Shop statt des erzeugten
    const [c] = await s.inTenant((tx) =>
      tx.select({ id: campaigns.id }).from(campaigns).where(eq(campaigns.runId, first!.id)),
    );
    const image = { basePath: `tenants/x/theme/${run}`, widths: [640], width: 1920, height: 800 };
    await expect(
      s.inTenant((tx) => setCampaignBanner(tx, s.tenant, c!.id, { ...image, alt: "  " }, s.userId)),
    ).rejects.toThrow("Alternativtext");
    await s.inTenant((tx) =>
      setCampaignBanner(tx, s.tenant, c!.id, { ...image, alt: "Kekse 20 % günstiger" }, s.userId),
    );
    const shown = await s.inTenant((tx) => activeCampaigns(tx, addDays(base, 9)));
    expect(shown.map((v) => v.ownBanner?.alt)).toEqual(["Kekse 20 % günstiger"]);
    // Die Medien zeigen die Verwendung (Löschen fragt dann nach)
    const usage = await s.inTenant((tx) => mediaUsage(tx, s.shopId, [image.basePath]));
    expect(usage.get(image.basePath)?.[0]?.label).toMatch(/^Angebotsbanner „Butterkekse“/);
  });

  it("Lauf, der schon live ist, behält seinen Termin", async () => {
    const s = await setup();
    await tick(s, at(1, 3, 8));
    await tick(s, at(1, 4, 8, 1));
    const [live] = await runs(s);
    expect(live!.status).toBe("live");
    await expect(
      s.inTenant((tx) =>
        rescheduleRun(
          tx,
          s.tenant,
          live!.id,
          { liveDay: addDays(base, 2), liveHour: 8, endsOn: addDays(base, 5) },
          s.userId,
          at(1, 4, 9),
        ),
      ),
    ).rejects.toThrow("schon live oder vorbei");
  });
});

describe("Angebot selbst anlegen (Sprint M18)", () => {
  it("MHD-Charge mit festem Rabatt: auch bei ausgeschaltetem Automaten, kein Doppel", async () => {
    const s = await setup();
    await s.inTenant((tx) =>
      saveAutomation(
        tx,
        s.tenant,
        { enabled: false, mode: "auto", config: DEFAULT_MHD_WEEKLY },
        s.userId,
      ),
    );
    const [batch] = await s.inTenant((tx) =>
      tx
        .select({ id: stockBatches.id })
        .from(stockBatches)
        .where(eq(stockBatches.number, "W-KURZ")),
    );
    const input = {
      target: { kind: "mhd" as const, batchId: batch!.id },
      percent: 25,
      liveDay: addDays(base, 1),
      liveHour: 9,
      endsOn: addDays(base, 4),
    };
    // Zu wenig Rabatt und Ende vor dem Start gehen nicht
    await expect(
      createManualRun(app, s.tenant, standard, { ...input, percent: 2 }, s.userId, at(1, 3, 8)),
    ).rejects.toThrow("Rabatt");
    await expect(
      createManualRun(
        app,
        s.tenant,
        standard,
        { ...input, endsOn: addDays(base, 0) },
        s.userId,
        at(1, 3, 8),
      ),
    ).rejects.toThrow("Das Ende liegt vor dem Start.");
    const manual = await createManualRun(app, s.tenant, standard, input, s.userId, at(1, 3, 8));
    expect(manual).toMatchObject({ status: "approved", origin: "manual", kind: "mhd" });
    expect(manual.decision).toMatchObject({ percent: 25, source: "manual", scheduled: true });
    await expect(
      createManualRun(app, s.tenant, standard, input, s.userId, at(1, 3, 8)),
    ).rejects.toThrow("schon ein offenes Angebot");

    // Automat an: der Wochenlauf läuft trotzdem, nimmt aber nicht dieselbe Charge
    await s.inTenant((tx) =>
      saveAutomation(
        tx,
        s.tenant,
        { enabled: true, mode: "auto", config: DEFAULT_MHD_WEEKLY },
        s.userId,
      ),
    );
    await tick(s, at(1, 3, 9));
    const week = await runs(s);
    const auto = week.filter((r) => r.origin === "auto");
    expect(auto.length).toBeGreaterThan(0);
    expect(auto.some((r) => r.batchId === batch!.id)).toBe(false);

    // Donnerstag 9 Uhr: live mit 25 % bis zum eigenen Ende
    await tick(s, at(1, 4, 9, 1));
    const live = (await runs(s)).find((r) => r.id === manual.id)!;
    expect(live.status).toBe("live");
    const offer = await s.inTenant((tx) => getOffer(tx, live.batchOfferId!, addDays(base, 1)));
    expect(offer).toMatchObject({ percent: 25, endsOn: addDays(base, 4) });
    const log = await logOf(s);
    expect(log.some((l) => l.startsWith("Angebot selbst angelegt (MHD): Butterkekse"))).toBe(true);
  });

  it("Restposten: Preis sinkt zum Start, Banner bis zum Ende", async () => {
    const s = await setup({ batches: [] });
    const { productId, variantId } = await s.inTenant(async (tx) => {
      const id = await saveProduct(tx, s.tenant, {
        title: "Kantenschneider",
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `M-${s.tenant.slice(0, 8)}`,
            ean: null,
            priceGross: 2000,
            taxRate: 19,
          },
        ],
      });
      const v = (await getProduct(tx, id))!.variants[0]!.id;
      await bookStock(tx, s.tenant, { variantId: v, quantity: 3, reason: "receipt" });
      return { productId: id, variantId: v };
    });
    const manual = await createManualRun(
      app,
      s.tenant,
      standard,
      {
        target: { kind: "remnant", productId },
        percent: 30,
        liveDay: addDays(base, 1),
        liveHour: 8,
        endsOn: addDays(base, 6),
      },
      s.userId,
      at(1, 3, 8),
    );
    expect(manual.decision).toMatchObject({
      offerPrice: 1400,
      listPrice: 2000,
      lastSaleDay: addDays(base, 6),
    });
    await tick(s, at(1, 4, 8, 1));
    expect((await runs(s)).find((r) => r.id === manual.id)!.status).toBe("live");
    const [price] = await s.inTenant((tx) =>
      tx.select({ p: variants.priceGross }).from(variants).where(eq(variants.id, variantId)),
    );
    expect(price!.p).toBe(1400);
  });
});
