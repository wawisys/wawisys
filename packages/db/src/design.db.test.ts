import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import {
  createPreviewToken,
  DesignError,
  designImages,
  DraftConflictError,
  discardDraft,
  getDesign,
  KEEP_VERSIONS,
  previewTheme,
  publishDraft,
  restoreVersion,
  saveDraft,
  themeImageInUse,
} from "./queries/design.js";
import { createTenant } from "./queries/tenants.js";
import { productImages, products, themeVersions, user } from "./schema/index.js";
import { DEFAULT_THEME, type ShopTheme } from "./theme.js";

/* Shop-Design mit Entwurf und Versionen (Phase G), als App-Rolle gegen wawisys_test. */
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
let tenant = "";
let other = "";
let userId = "";

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return {
    id,
    tenant: await createTenant(app, {
      ownerUserId: id,
      companyName: label,
      slug: `${label}-${run}`,
    }),
  };
}

const design = (t: string) => withTenant(app, t, async (tx) => (await getDesign(tx))!);
const theme = (patch: Partial<ShopTheme>): ShopTheme => ({ ...DEFAULT_THEME, ...patch });

beforeAll(async () => {
  const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");
  await migrate(owner, { migrationsFolder });
  const a = await makeTenant("da");
  const b = await makeTenant("db");
  tenant = a.tenant;
  userId = a.id;
  other = b.tenant;
});

afterAll(async () => {
  await owner.execute(sql`delete from tenants where id in (${tenant}, ${other})`);
  await owner.execute(sql`delete from "user" where email like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Shop-Design mit Entwurf", () => {
  it("Entwurf ändert das Live-Design nicht", async () => {
    const { shopId } = await design(tenant);
    await withTenant(app, tenant, (tx) =>
      saveDraft(tx, shopId, theme({ brandColor: "#7a1f3d", homeLayout: "ruhig" })),
    );
    const d = await design(tenant);
    expect(d.live.brandColor).toBe(DEFAULT_THEME.brandColor);
    expect(d.draft?.brandColor).toBe("#7a1f3d");
    expect(d.draft?.homeLayout).toBe("ruhig");
  });

  it("zu schwacher Kontrast wird mit Begründung abgelehnt", async () => {
    const { shopId } = await design(tenant);
    const error = await withTenant(app, tenant, (tx) =>
      saveDraft(tx, shopId, theme({ brandColor: "#ffd400" })),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DesignError);
    expect((error as DesignError).problems[0]?.field).toBe("brandColor");
    expect((error as DesignError).message).toMatch(/4,5 : 1/);
  });

  it("Vorschau zeigt den Entwurf nur mit gültigem Token", async () => {
    const { shopId } = await design(tenant);
    const { token } = await withTenant(app, tenant, (tx) => createPreviewToken(tx, shopId));
    const shown = await withTenant(app, tenant, (tx) => previewTheme(tx, shopId, token));
    expect(shown?.brandColor).toBe("#7a1f3d");
    expect(
      await withTenant(app, tenant, (tx) => previewTheme(tx, shopId, "x".repeat(32))),
    ).toBeNull();
    const later = new Date(Date.now() + 25 * 3_600_000);
    expect(
      await withTenant(app, tenant, (tx) => previewTheme(tx, shopId, token, later)),
    ).toBeNull();
  });

  it("Veröffentlichen: wird live, alte Fassung bleibt als Version, Vorschau endet", async () => {
    const { shopId } = await design(tenant);
    const { token } = await withTenant(app, tenant, (tx) => createPreviewToken(tx, shopId));
    await withTenant(app, tenant, (tx) => publishDraft(tx, { tenantId: tenant, shopId, userId }));
    const d = await design(tenant);
    expect(d.live.brandColor).toBe("#7a1f3d");
    expect(d.draft).toBeNull();
    expect(d.versions).toHaveLength(2);
    expect(d.versions[1]?.theme.brandColor).toBe(DEFAULT_THEME.brandColor);
    expect(await withTenant(app, tenant, (tx) => previewTheme(tx, shopId, token))).toBeNull();
  });

  it("zurück zu einer Version: landet im Entwurf, live erst nach dem Veröffentlichen", async () => {
    const d = await design(tenant);
    const first = d.versions.at(-1)!;
    await withTenant(app, tenant, (tx) => restoreVersion(tx, d.shopId, first.id));
    const after = await design(tenant);
    expect(after.draft?.brandColor).toBe(DEFAULT_THEME.brandColor);
    expect(after.live.brandColor).toBe("#7a1f3d");
    await withTenant(app, tenant, (tx) => discardDraft(tx, d.shopId));
    expect((await design(tenant)).draft).toBeNull();
  });

  it("ohne Entwurf gibt es nichts zu veröffentlichen", async () => {
    const { shopId } = await design(tenant);
    await expect(
      withTenant(app, tenant, (tx) => publishDraft(tx, { tenantId: tenant, shopId, userId })),
    ).rejects.toThrow(DesignError);
  });

  it(`behält die letzten ${KEEP_VERSIONS} Versionen`, async () => {
    const { shopId } = await design(tenant);
    for (let i = 0; i < KEEP_VERSIONS + 2; i++) {
      await withTenant(app, tenant, async (tx) => {
        await saveDraft(tx, shopId, theme({ heroTitle: `Version ${i}` }));
        await publishDraft(tx, { tenantId: tenant, shopId, userId });
      });
    }
    const d = await design(tenant);
    expect(d.versions).toHaveLength(KEEP_VERSIONS);
    expect(d.versions[0]?.theme.heroTitle).toBe(`Version ${KEEP_VERSIONS + 1}`);
  });

  it("Entwurf von Claude: markiert, bleibt markiert und geht in die Version über", async () => {
    const { shopId } = await design(tenant);
    await withTenant(app, tenant, (tx) =>
      saveDraft(tx, shopId, theme({ heroTitle: "Herbst" }), { byClaude: true }),
    );
    // Danach im Admin weiterbearbeitet: Claude war trotzdem beteiligt
    await withTenant(app, tenant, (tx) => saveDraft(tx, shopId, theme({ heroTitle: "Herbst!" })));
    expect((await design(tenant)).draftByClaude).toBe(true);
    await withTenant(app, tenant, (tx) => publishDraft(tx, { tenantId: tenant, shopId, userId }));
    const d = await design(tenant);
    expect(d.draftByClaude).toBe(false);
    expect(d.versions[0]?.byClaude).toBe(true);
    expect(d.versions[1]?.byClaude).toBe(false);
  });

  it("Bilder zur Auswahl: Bannerbilder und das erste Bild aktiver Artikel", async () => {
    const { shopId } = await design(tenant);
    const hero = {
      basePath: `tenants/${tenant}/theme/abc123`,
      widths: [640],
      width: 1600,
      height: 600,
    };
    await withTenant(app, tenant, async (tx) => {
      await saveDraft(tx, shopId, theme({ heroImage: hero }));
      const [on] = await tx
        .insert(products)
        .values([
          { tenantId: tenant, title: "Leinenkleid", slug: `kleid-${run}` },
          { tenantId: tenant, title: "Alt", slug: `alt-${run}`, active: false },
        ])
        .returning();
      const [off] = await tx
        .select()
        .from(products)
        .where(sql`slug = ${`alt-${run}`}`);
      const img = (productId: string, name: string, position: number) => ({
        tenantId: tenant,
        productId,
        basePath: `tenants/${tenant}/products/${productId}/${name}`,
        widths: [320, 640],
        width: 800,
        height: 1000,
        position,
      });
      await tx
        .insert(productImages)
        .values([img(on!.id, "zwei", 1), img(on!.id, "eins", 0), img(off!.id, "aus", 0)]);
    });
    const images = await withTenant(app, tenant, (tx) => designImages(tx, shopId));
    expect(images.map((i) => i.id)[0]).toBe("banner-abc123");
    const fromProducts = images.filter((i) => i.id.startsWith("artikel-"));
    expect(fromProducts).toHaveLength(1);
    expect(fromProducts[0]?.image.basePath).toMatch(/\/eins$/);
    expect(fromProducts[0]?.label).toContain("Leinenkleid");
    await withTenant(app, tenant, (tx) => discardDraft(tx, shopId));
  });

  it("Bilder in Vorlagen (Phase W) gelten als genutzt und werden nicht gelöscht", async () => {
    const { shopId } = await design(tenant);
    const image = (name: string) => ({
      basePath: `tenants/${tenant}/theme/${name}`,
      widths: [640],
      width: 1600,
      height: 600,
    });
    const page = (name: string) => ({
      ...DEFAULT_THEME.templates,
      home: [
        { id: "b", type: "hero", visible: true, settings: { image: image(name) }, blocks: [] },
      ],
    });
    await withTenant(app, tenant, async (tx) => {
      await saveDraft(tx, shopId, theme({ templates: page("vorlage1") as ShopTheme["templates"] }));
      expect(await themeImageInUse(tx, shopId, image("vorlage1").basePath)).toBe(true);
      await publishDraft(tx, { tenantId: tenant, shopId, userId });
      // Neues Bild im Entwurf: das alte steckt weiter in der Version, bleibt also
      await saveDraft(tx, shopId, theme({ templates: page("vorlage2") as ShopTheme["templates"] }));
      const { unusedImages } = await publishDraft(tx, { tenantId: tenant, shopId, userId });
      expect(unusedImages).toEqual([]);
      const images = await designImages(tx, shopId);
      expect(images.map((i) => i.id)).toEqual(
        expect.arrayContaining(["banner-vorlage1", "banner-vorlage2"]),
      );
    });
  });

  it("Verlauf: wer wann was geändert hat, Claude erkennbar", async () => {
    const { shopId } = await design(tenant);
    await withTenant(app, tenant, async (tx) => {
      await saveDraft(tx, shopId, theme({ heroTitle: "Neu" }), { by: "Len" });
      await saveDraft(tx, shopId, theme({ heroTitle: "Neu", brandColor: "#1f4e79" }), {
        byClaude: true,
      });
    });
    const d = await design(tenant);
    expect(d.draftLog.map((c) => [c.by, c.claude, c.fields])).toEqual([
      ["Claude", true, ["Hauptfarbe"]],
      ["Len", false, expect.arrayContaining(["Banner-Überschrift"])],
    ]);
  });

  it("geändert, während die Seite offen war: weder speichern noch veröffentlichen", async () => {
    const seen = await design(tenant);
    await withTenant(app, tenant, (tx) =>
      saveDraft(tx, seen.shopId, theme({ heroTitle: "Von Claude" }), { byClaude: true }),
    );
    const save = await withTenant(app, tenant, (tx) =>
      saveDraft(tx, seen.shopId, theme({ heroTitle: "Von Len" }), {
        by: "Len",
        expected: seen.draftUpdatedAt,
      }),
    ).catch((e: unknown) => e);
    expect(save).toBeInstanceOf(DraftConflictError);
    expect((save as DraftConflictError).message).toContain("Claude");
    await expect(
      withTenant(app, tenant, (tx) =>
        publishDraft(tx, {
          tenantId: tenant,
          shopId: seen.shopId,
          userId,
          expected: seen.draftUpdatedAt,
        }),
      ),
    ).rejects.toBeInstanceOf(DraftConflictError);
    const now = await design(tenant);
    expect(now.draft?.heroTitle).toBe("Von Claude");
    // Mit dem aktuellen Stand geht es, danach ist der Verlauf leer
    await withTenant(app, tenant, (tx) =>
      publishDraft(tx, {
        tenantId: tenant,
        shopId: now.shopId,
        userId,
        expected: now.draftUpdatedAt,
      }),
    );
    const after = await design(tenant);
    expect(after.live.heroTitle).toBe("Von Claude");
    expect(after.draftLog).toEqual([]);
  });

  it("ohne offenen Entwurf: Stand „keiner“ passt, ein alter Stand nicht", async () => {
    const { shopId } = await design(tenant);
    await withTenant(app, tenant, (tx) =>
      saveDraft(tx, shopId, theme({ heroTitle: "Erster" }), { by: "Len", expected: null }),
    );
    await expect(
      withTenant(app, tenant, (tx) =>
        saveDraft(tx, shopId, theme({ heroTitle: "Zweiter" }), { by: "Len", expected: null }),
      ),
    ).rejects.toBeInstanceOf(DraftConflictError);
    await withTenant(app, tenant, (tx) => discardDraft(tx, shopId));
  });

  it("Firma B sieht weder Entwurf noch Versionen von A", async () => {
    await withTenant(app, other, async (tx) => {
      expect(await tx.select().from(themeVersions)).toHaveLength(0);
      expect((await getDesign(tx))?.draft).toBeNull();
    });
  });
});

describe("Uhr der App voraus (Ausreißer vom 27.10.)", () => {
  it("die erste Version liegt immer vor der neuen, auch wenn der Shop „aus der Zukunft“ stammt", async () => {
    const c = await makeTenant("dc");
    try {
      const { shopId } = await design(c.tenant);
      await withTenant(app, c.tenant, (tx) => saveDraft(tx, shopId, theme({ heroTitle: "Neu" })));
      // Zeit aus der App (updated_at) eine Minute vor der Uhr der Datenbank
      await owner.execute(
        sql`update shops set updated_at = now() + interval '1 minute' where id = ${shopId}`,
      );
      await withTenant(app, c.tenant, (tx) =>
        publishDraft(tx, { tenantId: c.tenant, shopId, userId: c.id }),
      );
      const d = await design(c.tenant);
      expect(d.versions.map((v) => v.theme.heroTitle)).toEqual(["Neu", ""]);
    } finally {
      await owner.execute(sql`delete from tenants where id = ${c.tenant}`);
    }
  });
});
