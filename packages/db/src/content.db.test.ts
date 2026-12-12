import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  contentLinks,
  getPublishedContent,
  listContentSitemap,
  listPublishedPosts,
  menuContent,
  resetShopMenu,
  saveContentPage,
  saveShopMenu,
  setContentStatus,
  shopMenuItems,
} from "./queries/content.js";
import { resolveMenu } from "./menu-rules.js";
import { createTenant } from "./queries/tenants.js";
import { tenants, user } from "./schema/index.js";

/* Inhaltsseiten und Blog (U3) */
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

async function tenant(label: string) {
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const id = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(id);
  return id;
}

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

describe("Inhaltsseiten und Blog", () => {
  it("Adressen eindeutig, Entwurf unsichtbar, Veröffentlichen setzt das Datum einmal", async () => {
    const t = await tenant("inhalt-a");
    const first = await withTenant(app, t, (tx) =>
      saveContentPage(tx, t, {
        kind: "page",
        title: "Über uns",
        body: "Wir sind **Nordfaden**.\n\n![Laden](/media/tenants/x/content/a-1200.webp)",
        status: "draft",
        menu: "footer",
      }),
    );
    expect(first).toMatchObject({
      slug: "ueber-uns",
      excerpt: "Wir sind Nordfaden.",
      publishedAt: null,
    });
    expect(first.coverPath).toBe("/media/tenants/x/content/a-1200.webp");
    const second = await withTenant(app, t, (tx) =>
      saveContentPage(tx, t, { kind: "page", title: "Über uns", body: "", status: "draft" }),
    );
    expect(second.slug).toBe("ueber-uns-2");
    expect(
      await withTenant(app, t, (tx) => getPublishedContent(tx, "page", "ueber-uns")),
    ).toBeNull();

    const at = new Date("2026-11-01T10:00:00Z");
    const live = await withTenant(app, t, (tx) =>
      saveContentPage(
        tx,
        t,
        { ...first, kind: "page", status: "published", menu: "footer" },
        first.id,
        at,
      ),
    );
    expect(live.publishedAt).toEqual(at);
    const again = await withTenant(app, t, (tx) =>
      saveContentPage(
        tx,
        t,
        { ...live, kind: "page", status: "published", menu: "footer" },
        live.id,
      ),
    );
    expect(again.publishedAt).toEqual(at);
    expect(again.slug).toBe("ueber-uns");
    expect(await withTenant(app, t, (tx) => contentLinks(tx))).toEqual([
      { title: "Über uns", path: "/ueber-uns", menu: "footer" },
    ]);
  });

  it("Blog: neueste zuerst, Link in der Fußzeile, Sitemap", async () => {
    const t = await tenant("inhalt-b");
    for (const [title, day] of [
      ["Alt", 1],
      ["Neu", 5],
    ] as const) {
      await withTenant(app, t, (tx) =>
        saveContentPage(
          tx,
          t,
          { kind: "post", title, body: "Text", status: "published" },
          null,
          new Date(`2026-10-0${day}T10:00:00Z`),
        ),
      );
    }
    expect((await withTenant(app, t, (tx) => listPublishedPosts(tx))).map((p) => p.title)).toEqual([
      "Neu",
      "Alt",
    ]);
    expect(await withTenant(app, t, (tx) => contentLinks(tx))).toEqual([
      { title: "Blog", path: "/blog", menu: "footer" },
    ]);
    expect(
      (await withTenant(app, t, (tx) => listContentSitemap(tx))).map((s) => s.path).sort(),
    ).toEqual(["/blog/alt", "/blog/neu"]);
  });

  it("fremde Firma sieht nichts", async () => {
    const a = await tenant("inhalt-c");
    const b = await tenant("inhalt-d");
    await withTenant(app, a, (tx) =>
      saveContentPage(tx, a, { kind: "page", title: "Geheim", body: "", status: "published" }),
    );
    expect(await withTenant(app, b, (tx) => getPublishedContent(tx, "page", "geheim"))).toBeNull();
  });

  it("Menü: Standard aus der alten Einstellung, eigenes Menü, zurück zum Standard; je Firma", async () => {
    const a = await tenant("menue-a");
    const b = await tenant("menue-b");
    const page = await withTenant(app, a, (tx) =>
      saveContentPage(tx, a, {
        kind: "page",
        title: "FAQ",
        body: "Fragen",
        status: "published",
        menu: "footer",
      }),
    );
    // Speichern ohne menu behält die alte Einstellung
    await withTenant(app, a, (tx) =>
      saveContentPage(
        tx,
        a,
        { kind: "page", title: "FAQ", body: "Mehr Fragen", status: "published" },
        page.id,
      ),
    );
    const sources = async (t: string) => ({
      categories: [],
      subscriptions: false,
      ...(await withTenant(app, t, (tx) => menuContent(tx))),
    });
    const menus = await withTenant(app, a, async (tx) => shopMenuItems(tx, await sources(a)));
    expect(menus.footer.custom).toBe(false);
    expect(resolveMenu(menus.footer.items, await sources(a)).map((l) => l.href)).toEqual([
      "/faq",
      "/impressum",
      "/agb",
      "/widerruf",
      "/datenschutz",
      "/versand-zahlung",
    ]);

    const own = [
      { id: "1", kind: "link" as const, label: "Instagram", href: "https://instagram.com/x" },
      { id: "2", kind: "page" as const, ref: page.id, label: "Häufige Fragen" },
    ];
    await withTenant(app, a, (tx) => saveShopMenu(tx, a, "footer", own));
    await withTenant(app, a, (tx) => saveShopMenu(tx, a, "footer", own));
    const saved = await withTenant(app, a, async (tx) => shopMenuItems(tx, await sources(a)));
    // Gespeichert ohne Rechtsseiten: sie werden beim Lesen angehängt
    expect(saved.footer.custom).toBe(true);
    expect(saved.footer.items.slice(0, 2)).toEqual(own);
    expect(saved.footer.items.slice(2).map((i) => i.ref)).toEqual([
      "imprint",
      "terms",
      "withdrawal",
      "privacy",
      "shipping",
    ]);
    expect(saved.header.custom).toBe(false);

    // Firma B sieht das Menü von A nicht
    const other = await withTenant(app, b, async (tx) => shopMenuItems(tx, await sources(b)));
    expect(other.footer.custom).toBe(false);
    expect(other.footer.items.every((i) => i.kind === "legal")).toBe(true);

    await withTenant(app, a, (tx) => resetShopMenu(tx, "footer"));
    expect(
      (await withTenant(app, a, async (tx) => shopMenuItems(tx, await sources(a)))).footer.custom,
    ).toBe(false);
  });
});

describe("Seiten gesammelt veröffentlichen", () => {
  it("veröffentlicht ausgewählte Entwürfe, überspringt Rechtsseiten aus dem Umzug", async () => {
    const t = await tenant("sammel");
    const other = await tenant("sammel-b");
    const page = (title: string, note = "") =>
      withTenant(app, t, (tx) =>
        saveContentPage(tx, t, { kind: "page", title, body: "Text", status: "draft", note }),
      );
    const a = await page("Kalender Classic");
    const b = await page("Kalender Gourmet");
    const legal = await page(
      "Impressum",
      "Rechtsseite aus dem Umzug – nicht veröffentlichen. Rechtstexte gehören unter Rechtstexte.",
    );
    const when = new Date("2026-12-12T10:00:00Z");

    const result = await withTenant(app, t, (tx) =>
      setContentStatus(tx, [a.id, b.id, legal.id], "published", when),
    );
    expect(result).toEqual({ changed: 2, skipped: 1 });
    const live = await withTenant(app, t, (tx) => getPublishedContent(tx, "page", a.slug));
    expect(live?.publishedAt?.toISOString()).toBe(when.toISOString());
    expect(
      await withTenant(app, t, (tx) => getPublishedContent(tx, "page", legal.slug)),
    ).toBeNull();

    // Zurück in den Entwurf und wieder online: das erste Datum bleibt
    expect(await withTenant(app, t, (tx) => setContentStatus(tx, [a.id], "draft"))).toEqual({
      changed: 1,
      skipped: 0,
    });
    await withTenant(app, t, (tx) => setContentStatus(tx, [a.id], "published"));
    const again = await withTenant(app, t, (tx) => getPublishedContent(tx, "page", a.slug));
    expect(again?.publishedAt?.toISOString()).toBe(when.toISOString());

    // Fremder Tenant ändert nichts
    expect(await withTenant(app, other, (tx) => setContentStatus(tx, [b.id], "draft"))).toEqual({
      changed: 0,
      skipped: 0,
    });
  });
});
