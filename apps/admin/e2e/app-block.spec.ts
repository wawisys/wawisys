import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { ADMIN, E2E_BLOCK_PRODUCT, SHOP } from "./constants";
import { acceptNextDialog, blockForeignHosts, unique } from "./helpers";

/*
 * Abnahme F3 – Block einer App auf der Artikelseite: Zustimmung nennt die Domain, die Firma wählt
 * den Platz, der Worker holt die Daten mit Ausweis, der Shop zeigt sie im eigenen Design. Der
 * interaktive Teil lädt erst nach dem Klick. Ausblenden und Entfernen nehmen den Block weg.
 */

let server: Server;
let base = "";
let sessionSecret = "";
let title = "";
const requests: { url: URL; claims: Record<string, unknown>; valid: boolean }[] = [];
let embeds = 0;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url!, base);
    if (url.pathname === "/rechner") {
      embeds++;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(`<!doctype html><meta charset="utf-8"><p id="a">Rechner</p><script>
        let zugriff = "offen"; try { parent.document.title; } catch { zugriff = "gesperrt"; }
        document.getElementById("a").textContent = "Rechner läuft, Shop " + zugriff;</script>`);
    }
    if (url.pathname !== "/block") return res.writeHead(200).end("ok");
    const [head, body, mac] = (req.headers.authorization ?? "").replace("Bearer ", "").split(".");
    requests.push({
      url,
      claims: JSON.parse(Buffer.from(body ?? "", "base64url").toString() || "{}"),
      valid:
        mac === createHmac("sha256", sessionSecret).update(`${head}.${body}`).digest("base64url"),
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        title,
        text: "Fällt **klein** aus. <b>Kein HTML</b>",
        table: {
          columns: ["Größe", "Brustumfang", "Taillenumfang", "Ärmellänge", "Rückenlänge"],
          rows: [["S", "88 bis 92 cm", "76 bis 80 cm", "62 cm", "70 cm"]],
        },
        embed: { url: `${base}/rechner`, label: "Größe berechnen", height: 200 },
      }),
    );
  });
  await new Promise<void>((done) => server.listen(0, "localhost", done));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => new Promise((done) => server.close(done)));

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Block einer App im Shop zeigen, öffnen und ausblenden", async ({ page }, info) => {
  test.setTimeout(120_000);
  const name = `E2E Block ${unique(info)}`;
  title = `Größen ${name}`;
  await page.goto("/apps/eigene/neu");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Weiterleitungs-Adresse").fill(`${base}/verbunden`);
  await page.locator('input[name="scopes"][value="products:read"]').check();
  await page.getByLabel("Shop-Block").fill(`${base}/block`);
  await page.getByRole("button", { name: "App anlegen" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Datenschutz");
  await page.getByLabel("Datenschutzerklärung").fill("https://example.com/datenschutz");
  await page.getByRole("button", { name: "App anlegen" }).click();
  const secret = (await page.getByTestId("client-secret").textContent())!.trim();
  await page.getByRole("link", { name: "Weiter zum Installationslink" }).click();
  const link = new URL((await page.getByTestId("install-url").textContent())!.trim());

  await page.goto(`${link.pathname}${link.search}`);
  await expect(page.getByText(/auf deinen Artikelseiten im Shop/)).toContainText(
    new URL(base).host,
  );
  await page.getByRole("button", { name: "Verbinden" }).click();
  await page.waitForURL(/\/verbunden\?code=/);
  const granted = await page.request.post(`${ADMIN}/api/apps/token`, {
    form: {
      grant_type: "authorization_code",
      client_id: link.searchParams.get("client_id")!,
      client_secret: secret,
      code: new URL(page.url()).searchParams.get("code")!,
    },
  });
  sessionSecret = (await granted.json()).session_secret;
  expect(sessionSecret).toMatch(/^wwss_/);

  // Ohne gewählten Platz fragt niemand die App
  const shopUrl = `${SHOP}/produkt/${E2E_BLOCK_PRODUCT.slug}`;
  const block = page.locator("[data-app-block]").filter({ hasText: title });
  await page.goto(shopUrl);
  await expect(block).toHaveCount(0);

  await page.goto("/apps");
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row.getByText("Der Block steht nicht im Shop.")).toBeVisible();
  await row.getByLabel("Block im Shop").selectOption("product_top");
  await row.getByRole("button", { name: "Speichern" }).click();
  await expect(row.getByText(/Noch nichts geladen/)).toBeVisible();

  await expect(async () => {
    await page.goto(shopUrl);
    await expect(block).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 40_000, intervals: [2_000] });
  const seen = requests[0]!;
  expect(seen.valid).toBe(true);
  expect(seen.claims.sub).toBe("shop");
  expect(seen.url.searchParams.get("slug")).toBe(E2E_BLOCK_PRODUCT.slug);
  expect(seen.url.searchParams.get("sku")).toBe(E2E_BLOCK_PRODUCT.sku);
  // Mehrere Aufrufe, eine Anfrage an die App
  await page.reload();
  expect(requests).toHaveLength(1);

  await expect(block.getByRole("heading", { level: 2, name: title })).toBeVisible();
  await expect(block.getByText("<b>Kein HTML</b>")).toBeVisible();
  await expect(block.getByRole("cell", { name: "88 bis 92 cm" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await block.screenshot({ path: info.outputPath("block.png") });

  // Die CSP des Shops gibt es nur im Betrieb (csp.test.ts)
  expect(embeds).toBe(0);
  await expect(block.getByText(/Beim Laden werden Daten/)).toBeVisible();
  await block.getByRole("button", { name: "Größe berechnen" }).click();
  await expect(
    page.frameLocator('iframe[title="Größe berechnen"]').getByText("Rechner läuft, Shop gesperrt"),
  ).toBeVisible();

  await page.goto("/apps");
  await expect(row.getByText(/1 Artikel mit Block, zuletzt geladen/)).toBeVisible();
  await row.locator("[data-shop-block]").screenshot({ path: info.outputPath("verwaltung.png") });
  await row.getByRole("button", { name: "Neu laden" }).click();
  await expect.poll(() => requests.length, { timeout: 20_000 }).toBe(2);
  await row.getByLabel("Block im Shop").selectOption("");
  await row.getByRole("button", { name: "Speichern" }).click();
  await expect(row.getByText("Der Block steht nicht im Shop.")).toBeVisible();
  await page.goto(shopUrl);
  await expect(block).toHaveCount(0);

  await page.goto("/apps");
  acceptNextDialog(page);
  await row.getByRole("button", { name: "Entfernen" }).click();
  await expect(row.getByText("entfernt", { exact: true })).toBeVisible();
  await expect(row.locator("[data-shop-block]")).toHaveCount(0);
  await page.goto("/apps/eigene");
  await page.getByRole("link", { name }).click();
  acceptNextDialog(page);
  await page.getByRole("button", { name: "App löschen" }).click();
  await expect(page).toHaveURL(/\/apps\/eigene$/);
});
