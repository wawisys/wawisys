import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { saveContentPage } from "./queries/content.js";
import { getDesign, saveDraft } from "./queries/design.js";
import { mediaUsage } from "./queries/media.js";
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
