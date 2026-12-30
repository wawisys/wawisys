import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { saveContentPage } from "./queries/content.js";
import { designImages, getDesign, saveDraft } from "./queries/design.js";
import {
  forgetMediaAsset,
  listMediaAssets,
  mediaAlts,
  mediaUsage,
  recordMediaAsset,
  setMediaAlt,
} from "./queries/media.js";
import { createNewsletterCampaign } from "./queries/newsletter.js";
import { createTenant } from "./queries/tenants.js";
import { newsletterCampaigns, user } from "./schema/index.js";
import { DEFAULT_THEME } from "./theme.js";

/* Medienverwaltung: Wo wird ein Bild verwendet? Als App-Rolle gegen wawisys_test. */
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

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

beforeAll(async () => {
  const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");
  await migrate(owner, { migrationsFolder });
  tenant = await makeTenant("ma");
  other = await makeTenant("mb");
});

afterAll(async () => {
  await owner.execute(sql`delete from tenants where id in (${tenant}, ${other})`);
  await owner.execute(sql`delete from "user" where email like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("mediaUsage", () => {
  it("findet Bilder im Entwurf, in Seiten und Newslettern – nicht ungenutzte", async () => {
    const theme = `tenants/${tenant}/theme/aaaaaaaaaaaaaaaa`;
    const content = `tenants/${tenant}/content/bbbbbbbbbbbbbbbb`;
    const mail = `tenants/${tenant}/content/cccccccccccccccc`;
    const unused = `tenants/${tenant}/theme/dddddddddddddddd`;
    // Präfix eines anderen Bildes darf nicht als Treffer zählen
    const prefix = `tenants/${tenant}/theme/aaaaaaaaaaaaaaa`;

    const usage = await withTenant(app, tenant, async (tx) => {
      const { shopId } = (await getDesign(tx))!;
      await saveDraft(tx, shopId, {
        ...DEFAULT_THEME,
        heroImage: { basePath: theme, widths: [640], width: 640, height: 400 },
      });
      await saveContentPage(tx, tenant, {
        kind: "page",
        title: "Über uns",
        body: `Text\n\n![Laden](/media/${content}-1200.webp)`,
        status: "draft",
      });
      const id = await createNewsletterCampaign(tx, tenant, null);
      await tx
        .update(newsletterCampaigns)
        .set({ subject: "Herbst", body: `![](/media/${mail}-640.webp)` })
        .where(sql`id = ${id}`);
      return mediaUsage(tx, shopId, [theme, content, mail, unused, prefix]);
    });

    expect(usage.get(theme)?.map((u) => u.label)).toEqual(["Entwurf"]);
    expect(usage.get(content)?.map((u) => u.label)).toEqual(["Seite „Über uns“"]);
    expect(usage.get(mail)?.map((u) => u.label)).toEqual(["Newsletter „Herbst“"]);
    expect(usage.has(unused)).toBe(false);
    expect(usage.has(prefix)).toBe(false);
  });

  it("sieht nur die eigene Firma (RLS)", async () => {
    const theme = `tenants/${tenant}/theme/aaaaaaaaaaaaaaaa`;
    const usage = await withTenant(app, other, async (tx) => {
      const { shopId } = (await getDesign(tx))!;
      return mediaUsage(tx, shopId, [theme]);
    });
    expect(usage.size).toBe(0);
  });
});

describe("Medienbibliothek", () => {
  const basePath = () => `tenants/${tenant}/theme/eeeeeeeeeeeeeeee`;

  it("hält Name und Maße fest, setzt den Alt-Text und bietet das Bild im Editor an", async () => {
    const { assets, alts, images } = await withTenant(app, tenant, async (tx) => {
      await recordMediaAsset(tx, tenant, {
        basePath: basePath(),
        name: "header-marken",
        widths: [640, 1200],
        width: 2400,
        height: 800,
      });
      // doppelt hochgeladen: bleibt beim ersten Eintrag
      await recordMediaAsset(tx, tenant, {
        basePath: basePath(),
        name: "anders",
        widths: [640],
        width: 1,
        height: 1,
      });
      await setMediaAlt(tx, tenant, basePath(), "Ersatzteile für Mähroboter");
      // älteres Bild ohne Zeile bekommt nur den Alt-Text
      await setMediaAlt(tx, tenant, `tenants/${tenant}/content/ffffffffffffffff`, "Laden");
      const { shopId } = (await getDesign(tx))!;
      return {
        assets: await listMediaAssets(tx),
        alts: await mediaAlts(tx),
        images: await designImages(tx, shopId),
      };
    });
    const asset = assets.find((a) => a.basePath === basePath());
    expect(asset).toMatchObject({
      name: "header-marken",
      width: 2400,
      alt: "Ersatzteile für Mähroboter",
    });
    expect(alts.get(basePath())).toBe("Ersatzteile für Mähroboter");
    expect(alts.get(`tenants/${tenant}/content/ffffffffffffffff`)).toBe("Laden");
    const picked = images.filter((i) => i.id.startsWith("medien-"));
    // nur Bilder mit Maßen stehen zur Wahl
    expect(picked.map((i) => i.id)).toEqual(["medien-eeeeeeeeeeeeeeee"]);
    expect(picked[0]!.label).toBe("Bild „header-marken“ aus den Medien");
  });

  it("sieht nur die eigene Firma (RLS) und vergisst gelöschte Bilder", async () => {
    const foreign = await withTenant(app, other, (tx) => listMediaAssets(tx));
    expect(foreign).toEqual([]);
    const left = await withTenant(app, tenant, async (tx) => {
      await forgetMediaAsset(tx, basePath());
      return listMediaAssets(tx);
    });
    expect(left.some((a) => a.basePath === basePath())).toBe(false);
  });
});
