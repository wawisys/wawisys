import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart, getCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { accountCustomerId, closeAccount } from "./queries/customer-account.js";
import { placeOrder } from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import {
  deleteStaleWishlists,
  MAX_WISHLIST_ITEMS,
  mergeGuestWishlist,
  reorderToCart,
  setWishlistItem,
  WishlistError,
  wishlistCounts,
  wishlistProductIds,
} from "./queries/wishlist.js";
import { products, shops, tenants, user, variants, wishlists } from "./schema/index.js";

/* Merkliste und „Erneut bestellen“ (Sprint C13). */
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
  const label = `merk-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const [shop] = await inTenant((tx) => tx.select().from(shops));
  return { tenant, inTenant, shopId: shop!.id, email: `kundin-${label}-${run}@example.com` };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function product(s: Setup, title: string, stock = 5, price = 900) {
  return s.inTenant(async (tx) => {
    const id = await saveProduct(tx, s.tenant, {
      title,
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        {
          optionValues: {},
          sku: `${title.slice(0, 3)}-${randomUUID().slice(0, 6)}`,
          ean: null,
          priceGross: price,
          taxRate: 19,
        },
      ],
    });
    const variant = (await getProduct(tx, id))!.variants[0]!.id;
    if (stock > 0)
      await bookStock(tx, s.tenant, { variantId: variant, quantity: stock, reason: "receipt" });
    return { id, variant };
  });
}

async function order(s: Setup, lines: { variant: string; quantity: number }[]) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    for (const l of lines) await addToCart(tx, s.tenant, cartId, l.variant, l.quantity);
    return placeOrder(tx, {
      tenantId: s.tenant,
      shopId: s.shopId,
      cartId,
      email: s.email,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
      allowSubscriptions: false,
      sessionEmail: null,
    });
  });
}

describe("Merkliste", () => {
  it("Gast merkt und vergisst; die Liste gilt nur im eigenen Shop und ohne Konto", async () => {
    const s = await setup();
    const a = await product(s, "Tasse");
    const b = await product(s, "Teller");
    const guest = { customerId: null, guestId: null };
    const listId = await s.inTenant((tx) =>
      setWishlistItem(tx, s.tenant, s.shopId, guest, a.id, true),
    );
    expect(listId).toBeTruthy();
    const me = { customerId: null, guestId: listId };
    await s.inTenant((tx) => setWishlistItem(tx, s.tenant, s.shopId, me, b.id, true));
    // Doppelt merken ändert nichts
    await s.inTenant((tx) => setWishlistItem(tx, s.tenant, s.shopId, me, a.id, true));
    expect((await s.inTenant((tx) => wishlistProductIds(tx, s.shopId, me))).sort()).toEqual(
      [a.id, b.id].sort(),
    );
    await s.inTenant((tx) => setWishlistItem(tx, s.tenant, s.shopId, me, a.id, false));
    expect(await s.inTenant((tx) => wishlistProductIds(tx, s.shopId, me))).toEqual([b.id]);

    // Fremder Shop-Schlüssel oder Unsinn im Cookie → keine Liste
    expect(await s.inTenant((tx) => wishlistProductIds(tx, randomUUID(), me))).toEqual([]);
    expect(
      await s.inTenant((tx) =>
        wishlistProductIds(tx, s.shopId, { customerId: null, guestId: "kaputt" }),
      ),
    ).toEqual([]);

    // Inaktive oder unbekannte Artikel lassen sich nicht merken
    await s.inTenant((tx) =>
      tx.update(products).set({ active: false }).where(eq(products.id, a.id)),
    );
    await expect(
      s.inTenant((tx) => setWishlistItem(tx, s.tenant, s.shopId, me, a.id, true)),
    ).rejects.toThrow(WishlistError);
    await expect(
      s.inTenant((tx) => setWishlistItem(tx, s.tenant, s.shopId, me, randomUUID(), true)),
    ).rejects.toThrow(WishlistError);
  });

  it("Anmeldung übernimmt die Gast-Liste ins Konto, ohne Dubletten", async () => {
    const s = await setup();
    const a = await product(s, "Tasse");
    const b = await product(s, "Teller");
    const c = await product(s, "Kanne");
    const customerId = (await s.inTenant((tx) => accountCustomerId(tx, s.tenant, s.email, true)))!;
    const account = { customerId, guestId: null };
    await s.inTenant((tx) => setWishlistItem(tx, s.tenant, s.shopId, account, a.id, true));

    const guestId = (await s.inTenant((tx) =>
      setWishlistItem(tx, s.tenant, s.shopId, { customerId: null, guestId: null }, a.id, true),
    ))!;
    const guest = { customerId: null, guestId };
    await s.inTenant((tx) => setWishlistItem(tx, s.tenant, s.shopId, guest, b.id, true));
    await s.inTenant((tx) => setWishlistItem(tx, s.tenant, s.shopId, guest, c.id, true));

    expect(await s.inTenant((tx) => mergeGuestWishlist(tx, s.shopId, guestId, customerId))).toBe(
      true,
    );
    expect((await s.inTenant((tx) => wishlistProductIds(tx, s.shopId, account))).sort()).toEqual(
      [a.id, b.id, c.id].sort(),
    );
    // Gast-Liste ist weg, ein zweites Übernehmen findet nichts
    expect(await s.inTenant((tx) => wishlistProductIds(tx, s.shopId, guest))).toEqual([]);
    expect(await s.inTenant((tx) => mergeGuestWishlist(tx, s.shopId, guestId, customerId))).toBe(
      false,
    );

    // Konto ohne Liste: die Gast-Liste wird zu seiner
    const other = (await s.inTenant((tx) =>
      accountCustomerId(tx, s.tenant, `zwei-${s.email}`, true),
    ))!;
    const guest2 = (await s.inTenant((tx) =>
      setWishlistItem(tx, s.tenant, s.shopId, { customerId: null, guestId: null }, b.id, true),
    ))!;
    await s.inTenant((tx) => mergeGuestWishlist(tx, s.shopId, guest2, other));
    expect(
      await s.inTenant((tx) =>
        wishlistProductIds(tx, s.shopId, { customerId: other, guestId: null }),
      ),
    ).toEqual([b.id]);

    // Anzahl je Artikel für den Admin: a 1×, b 2×, c 1×
    const counts = await s.inTenant((tx) => wishlistCounts(tx));
    expect(counts.get(a.id)).toBe(1);
    expect(counts.get(b.id)).toBe(2);
    expect(counts.get(c.id)).toBe(1);
    expect((await s.inTenant((tx) => wishlistCounts(tx, [c.id]))).size).toBe(1);

    // Konto schließen: die Merkliste geht mit
    await s.inTenant((tx) => closeAccount(tx, s.email));
    expect(await s.inTenant((tx) => wishlistProductIds(tx, s.shopId, account))).toEqual([]);
  });

  it("Höchstzahl je Liste", async () => {
    const s = await setup();
    const a = await product(s, "Tasse");
    const b = await product(s, "Teller");
    const guestId = (await s.inTenant((tx) =>
      setWishlistItem(tx, s.tenant, s.shopId, { customerId: null, guestId: null }, a.id, true),
    ))!;
    // Liste künstlich auffüllen (Artikel direkt anlegen ist schneller als saveProduct)
    await s.inTenant(async (tx) => {
      const rows = Array.from({ length: MAX_WISHLIST_ITEMS - 1 }, (_, i) => ({
        tenantId: s.tenant,
        title: `Füll ${i}`,
        slug: `fuell-${i}-${run}`,
        active: true,
      }));
      const ids = await tx.insert(products).values(rows).returning({ id: products.id });
      await tx.execute(sql`insert into wishlist_items (wishlist_id, tenant_id, product_id)
        select ${guestId}, ${s.tenant}, unnest(${sql.raw(`array[${ids.map((r) => `'${r.id}'`).join(",")}]`)}::uuid[])`);
    });
    await expect(
      s.inTenant((tx) =>
        setWishlistItem(tx, s.tenant, s.shopId, { customerId: null, guestId }, b.id, true),
      ),
    ).rejects.toThrow(WishlistError);
  });

  it("Mandantentrennung und Aufräumen alter Gast-Listen", async () => {
    const s = await setup();
    const t = await setup();
    const a = await product(s, "Tasse");
    const guestId = (await s.inTenant((tx) =>
      setWishlistItem(tx, s.tenant, s.shopId, { customerId: null, guestId: null }, a.id, true),
    ))!;
    // Andere Firma sieht die Liste nicht, auch nicht mit der ID
    expect(await t.inTenant((tx) => tx.select().from(wishlists))).toEqual([]);
    expect(
      await t.inTenant((tx) => wishlistProductIds(tx, s.shopId, { customerId: null, guestId })),
    ).toEqual([]);
    // Fremden Artikel in die eigene Liste: unbekannt
    await expect(
      t.inTenant((tx) =>
        setWishlistItem(tx, t.tenant, t.shopId, { customerId: null, guestId: null }, a.id, true),
      ),
    ).rejects.toThrow(WishlistError);

    // Konto-Liste bleibt, Gast-Liste nach 180 Tagen weg
    const customerId = (await s.inTenant((tx) => accountCustomerId(tx, s.tenant, s.email, true)))!;
    await s.inTenant((tx) =>
      setWishlistItem(tx, s.tenant, s.shopId, { customerId, guestId: null }, a.id, true),
    );
    await owner
      .update(wishlists)
      .set({ updatedAt: sql`now() - interval '181 days'` })
      .where(eq(wishlists.tenantId, s.tenant));
    expect(await deleteStaleWishlists(app)).toBeGreaterThanOrEqual(1);
    const left = await owner.select().from(wishlists).where(eq(wishlists.tenantId, s.tenant));
    expect(left.map((w) => w.customerId)).toEqual([customerId]);
  });
});

describe("Erneut bestellen", () => {
  it("legt die Positionen zu heutigen Preisen in den Korb und nennt, was fehlt", async () => {
    const s = await setup();
    const tasse = await product(s, "Tasse", 10, 900);
    const teller = await product(s, "Teller", 3);
    const kanne = await product(s, "Kanne", 5);
    const done = await order(s, [
      { variant: tasse.variant, quantity: 2 },
      { variant: teller.variant, quantity: 2 },
      { variant: kanne.variant, quantity: 1 },
    ]);
    // Seitdem: Tasse teurer, Teller nur noch 1 Stück (3 − 2 verkauft), Kanne nicht mehr im Sortiment
    await s.inTenant(async (tx) => {
      await tx.update(variants).set({ priceGross: 1100 }).where(eq(variants.id, tasse.variant));
      await tx.update(products).set({ active: false }).where(eq(products.id, kanne.id));
    });

    const result = await s.inTenant(async (tx) => {
      const cartId = await createCart(tx, s.tenant, s.shopId);
      const r = await reorderToCart(tx, s.tenant, s.shopId, cartId, done.statusToken);
      return { r, cart: await getCart(tx, cartId, s.shopId) };
    });
    expect(result.r).toEqual({
      added: 2,
      skipped: [{ title: "Kanne", reason: "gone" }],
      reduced: ["Teller"],
    });
    const lines = result.cart!.lines;
    expect(lines.find((l) => l.variantId === tasse.variant)?.quantity).toBe(2);
    expect(lines.find((l) => l.variantId === tasse.variant)?.priceGross).toBe(1100);
    expect(lines.find((l) => l.variantId === teller.variant)?.quantity).toBe(1);
  });

  it("nur Bestellungen dieses Shops", async () => {
    const s = await setup();
    const tasse = await product(s, "Tasse");
    const done = await order(s, [{ variant: tasse.variant, quantity: 1 }]);
    const r = await s.inTenant(async (tx) => {
      const cartId = await createCart(tx, s.tenant, s.shopId);
      return reorderToCart(tx, s.tenant, randomUUID(), cartId, done.statusToken);
    });
    expect(r).toBeNull();
    const t = await setup();
    const other = await t.inTenant(async (tx) => {
      const cartId = await createCart(tx, t.tenant, t.shopId);
      return reorderToCart(tx, t.tenant, t.shopId, cartId, done.statusToken);
    });
    expect(other).toBeNull();
  });
});
