import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createDb } from "@wawisys/db";
import { TYPENSCHILD_PNC, TYPENSCHILD_Y4M } from "./typenschild";

/*
 * Kamera-Suche nach Herstellernummer (Sprint Q9): Knopf nur mit Schalter im Abschnitt „Suche“,
 * die Fake-Kamera zeigt ein Typenschild, die erkannte Nummer antippen → Suchseite mit Treffer.
 * Alle Anfragen werden mitgeschnitten: keine trägt Bilddaten, keine geht an fremde Hosts.
 */

const SHOP = "/s/demo";
const OWNER =
  process.env.MIGRATION_DATABASE_URL ??
  "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys";
const PRODUCT = "Leinenhemd Fjord";
// Vorlage einer (nicht vorhandenen) Landingpage: Schlüssel muss eine UUID sein
const PAGE_KEY = randomUUID();

test.use({
  permissions: ["camera"],
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${TYPENSCHILD_Y4M}`,
    ],
  },
});

test("Typenschild fotografieren, Nummer antippen, Treffer", async ({ page }, info) => {
  test.skip(info.project.name !== "mobil", "Kamera am Handy – einmal reicht");
  test.setTimeout(120_000);
  const db = createDb(OWNER, { max: 1 });
  const [before] = await db.$client<{ id: string; parts: string[]; theme: unknown }[]>`
    select p.id, p.part_numbers as parts, s.theme_settings as theme
    from products p join tenants t on t.id = p.tenant_id join shops s on s.tenant_id = t.id
    where t.slug = 'demo' and p.title = ${PRODUCT}`;
  if (!before) throw new Error(`${PRODUCT} fehlt – zuerst pnpm db:seed`);
  const setCamera = (on: boolean) => db.$client`
    update shops set theme_settings = jsonb_set(theme_settings, ${`{templates,pages,${PAGE_KEY}}`}::text[],
      ${JSON.stringify(
        on
          ? [
              {
                id: "suche-kamera",
                type: "search",
                visible: true,
                settings: { camera: true },
                blocks: [],
              },
            ]
          : [],
      )}::jsonb, true)
    where tenant_id = (select id from tenants where slug = 'demo')`;
  try {
    await db.$client`update products set part_numbers = ${["967623401"]} where id = ${before.id}`;
    // Ohne Schalter kein Kamera-Knopf
    await setCamera(false);
    await page.goto(`${SHOP}/suche`);
    await expect(page.getByRole("combobox", { name: "Artikel suchen" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Nummer mit der Kamera lesen" })).toHaveCount(0);

    await setCamera(true);
    const requests: { url: string; method: string; body: number }[] = [];
    page.on("request", (r) =>
      requests.push({ url: r.url(), method: r.method(), body: r.postDataBuffer()?.length ?? 0 }),
    );
    await page.goto(`${SHOP}/suche`);
    const banner = page.getByRole("region", { name: "Cookie-Einstellungen" });
    if (await banner.isVisible().catch(() => false))
      await banner.getByRole("button", { name: "Optionale Cookies deaktivieren" }).click();
    await page.getByRole("button", { name: "Nummer mit der Kamera lesen" }).click();
    const dialog = page.getByRole("dialog", { name: "Nummer vom Typenschild lesen" });
    await expect(
      dialog.getByText("Das Foto verlässt dein Handy nicht", { exact: false }),
    ).toBeVisible();
    // Warten, bis die Fake-Kamera Bilder liefert
    await expect
      .poll(() => dialog.locator("video").evaluate((v: HTMLVideoElement) => v.videoWidth))
      .toBeGreaterThan(0);
    await dialog.getByRole("button", { name: "Foto" }).click();
    const choice = dialog.getByRole("link", {
      name: new RegExp(`^${TYPENSCHILD_PNC.replace(/-/g, " ")}`),
    });
    await expect(choice).toBeVisible({ timeout: 60_000 });
    await expect(choice).toContainText("1 Treffer");
    // Die Nummer mit Treffer steht vorn, die Seriennummer nicht
    await expect(dialog.getByRole("link").first()).toHaveText(
      new RegExp(`^${TYPENSCHILD_PNC.replace(/-/g, " ")}`),
    );
    // Kamera ist aus, sobald das Bild gelesen ist
    expect(await dialog.locator("video").evaluate((v: HTMLVideoElement) => v.srcObject)).toBeNull();
    await choice.click();
    await expect(page).toHaveURL(/\/suche\?q=967(\+|%20)62(\+|%20)34(\+|%20)01$/);
    await expect(page.getByRole("link", { name: new RegExp(PRODUCT) }).first()).toBeVisible();

    // Nichts mit Bilddaten: keine Uploads, keine fremden Hosts, nur kleine GET-Anfragen
    expect(requests.filter((r) => r.method !== "GET")).toEqual([]);
    expect(requests.filter((r) => r.body > 0)).toEqual([]);
    expect(requests.filter((r) => !r.url.startsWith("http://localhost:3101/"))).toEqual([]);
    expect(requests.filter((r) => /data:image|blob:/.test(r.url))).toEqual([]);
    // Texterkennung kam vom eigenen Server
    expect(requests.some((r) => r.url.endsWith("/ocr/lang/eng.traineddata.gz"))).toBe(true);
  } finally {
    await db.$client`update products set part_numbers = ${before.parts} where id = ${before.id}`;
    await db.$client`update shops set theme_settings = ${JSON.stringify(before.theme)}::jsonb
      where tenant_id = (select id from tenants where slug = 'demo')`;
    await db.$client.end();
  }
});
