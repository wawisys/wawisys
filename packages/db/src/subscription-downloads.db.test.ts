import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import {
  addProductFile,
  downloadAccess,
  downloadsForEmail,
  downloadsForOrder,
  signDownload,
  verifyDownload,
} from "./queries/downloads.js";
import { applyPaymentStatus, markOrderPaid, OrderError, placeOrder } from "./queries/orders.js";
import { createSubscriptionCancellation } from "./queries/subscription-contracts.js";
import { orders, products, tenants, user, variants } from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";
import { withTenant } from "./client.js";

/* Digitale Artikel und Ausgaben (Sprint S8 Schritt 3). */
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
const world = worldFactory(app, run, created);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SECRET = "x".repeat(40);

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

/** Magazin: digital, monatlich */
const magazine = () =>
  world({
    delivery: "none",
    quantity: 1,
    plan: {
      name: "Magazin monatlich",
      intervalUnit: "month",
      intervalCount: 1,
      discount: { type: "none" },
    },
  });
type World = Awaited<ReturnType<typeof magazine>>;

async function file(w: World, name: string, releasedAt: Date | null) {
  return w.inTenant(async (tx) => {
    const [row] = await tx
      .select({ productId: variants.productId })
      .from(variants)
      .where(eq(variants.id, w.variant));
    return addProductFile(tx, w.tenant, {
      productId: row!.productId,
      name,
      fileName: `${name}.pdf`,
      path: `tenants/${w.tenant}/downloads/${randomUUID()}`,
      size: 1000,
      mime: "application/pdf",
      releasedAt,
    });
  });
}

const names = (list: { name: string }[]) => list.map((d) => d.name).sort();

describe("Digitale Ausgaben", () => {
  it("Abo: Bonus, aktuelle Ausgabe beim Kauf und alle Ausgaben der bezahlten Zeit", async () => {
    const w = await magazine();
    const ordered = w.first.createdAt;
    await file(w, "Bonus", null);
    await file(w, "Alt", new Date(ordered.getTime() - 60 * DAY));
    await file(w, "Aktuell", new Date(ordered.getTime() - 5 * DAY));
    await file(w, "Mitte", new Date(ordered.getTime() + 10 * DAY));
    await file(w, "Nächste", new Date(ordered.getTime() + 40 * DAY));

    // Erscheint erst am Tag: vorher nicht, danach ja
    expect(names(await w.inTenant((tx) => downloadsForOrder(tx, w.first.id, ordered)))).toEqual([
      "Aktuell",
      "Bonus",
    ]);
    const later = new Date(ordered.getTime() + 45 * DAY);
    expect(names(await w.inTenant((tx) => downloadsForOrder(tx, w.first.id, later)))).toEqual([
      "Aktuell",
      "Bonus",
      "Mitte",
    ]);

    // Verlängerung bezahlt: deckt die nächste Ausgabe
    const c = await w.reload();
    await w.plan(new Date(c.nextAt!.getTime() + HOUR));
    const [renewal] = await w.renewals();
    expect(names(await w.inTenant((tx) => downloadsForEmail(tx, w.contract.email, later)))).toEqual(
      ["Aktuell", "Bonus", "Mitte"],
    );
    await w.inTenant((tx) =>
      applyPaymentStatus(tx, w.tenant, renewal!.id, "paid", { customerId: null, mandateId: null }),
    );
    expect(names(await w.inTenant((tx) => downloadsForEmail(tx, w.contract.email, later)))).toEqual(
      ["Aktuell", "Bonus", "Mitte", "Nächste"],
    );

    // Nach der Kündigung bleibt, was bezahlt ist
    await w.inTenant((tx) =>
      createSubscriptionCancellation(tx, w.tenant, {
        name: "Erika Mustermann",
        email: w.contract.email,
        contract: String(w.contract.number),
        kind: "ordinary",
        reason: "",
        effectiveDate: null,
      }),
    );
    expect((await w.inTenant((tx) => downloadsForEmail(tx, w.contract.email, later))).length).toBe(
      4,
    );
  });

  it("Einzelkauf: Bonus und aktuelle Ausgabe; unbezahlt oder storniert nichts", async () => {
    const w = await magazine();
    const old = await file(w, "Alt", new Date(Date.now() - 60 * DAY));
    await file(w, "Aktuell", new Date(Date.now() - DAY));
    await file(w, "Bonus", null);
    const buy = (digitalConsent: boolean) =>
      w.inTenant(async (tx) => {
        await tx.update(products).set({ subscriptionOnly: false });
        const cartId = await createCart(tx, w.tenant, w.shopId);
        await addToCart(tx, w.tenant, cartId, w.variant, 1);
        return placeOrder(tx, {
          digitalConsent,
          tenantId: w.tenant,
          shopId: w.shopId,
          cartId,
          email: "leser@example.com",
          phone: null,
          billingAddress: w.contract.billingAddress,
          shippingAddress: w.contract.billingAddress,
          paymentProvider: "prepayment",
          note: "",
          test: false,
          smallBusiness: false,
        });
      });
    // Ohne Zustimmung zum sofortigen Download keine Bestellung (§ 356 Abs. 5 BGB)
    await expect(buy(false)).rejects.toThrow(OrderError);
    const single = await buy(true);
    expect(single.digitalConsentAt).not.toBeNull();
    expect(await w.inTenant((tx) => downloadsForOrder(tx, single.id))).toEqual([]);
    await w.inTenant((tx) => markOrderPaid(tx, w.tenant, single.id));
    const list = await w.inTenant((tx) => downloadsForOrder(tx, single.id));
    expect(names(list)).toEqual(["Aktuell", "Bonus"]);
    expect(await w.inTenant((tx) => downloadAccess(tx, single.id, old.id))).toBeNull();
    expect(await w.inTenant((tx) => downloadAccess(tx, single.id, list[0]!.fileId))).toMatchObject({
      mime: "application/pdf",
    });

    // Storniert: keine Downloads mehr
    await w.inTenant((tx) =>
      tx.update(orders).set({ status: "cancelled" }).where(eq(orders.id, single.id)),
    );
    expect(await w.inTenant((tx) => downloadsForOrder(tx, single.id))).toEqual([]);
  });

  it("fremde Firma sieht weder Dateien noch Freischaltungen", async () => {
    const w = await magazine();
    const f = await file(w, "Bonus", null);
    const other = await magazine();
    expect(
      await withTenant(app, other.tenant, (tx) => downloadAccess(tx, w.first.id, f.id)),
    ).toBeNull();
  });
});

describe("Download-Links", () => {
  it("gültig bis zum Ablauf, nicht übertragbar", () => {
    const now = new Date("2026-11-01T10:00:00Z");
    const { expires, sig } = signDownload(SECRET, "o1", "f1", now);
    expect(verifyDownload(SECRET, "o1", "f1", expires, sig, now)).toBe(true);
    expect(verifyDownload(SECRET, "o1", "f2", expires, sig, now)).toBe(false);
    expect(verifyDownload(SECRET, "o1", "f1", expires + 1, sig, now)).toBe(false);
    expect(verifyDownload("y".repeat(40), "o1", "f1", expires, sig, now)).toBe(false);
    expect(
      verifyDownload(SECRET, "o1", "f1", expires, sig, new Date(now.getTime() + 25 * HOUR)),
    ).toBe(false);
  });
});
