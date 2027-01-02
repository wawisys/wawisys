import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { ADMIN } from "./constants";
import { acceptNextDialog, blockForeignHosts, unique } from "./helpers";

/*
 * Abnahme F1 – eigene App: anlegen, über den Installationslink zustimmen (mit Anmeldung davor),
 * Code gegen Zugang tauschen, REST-API mit genau den Rechten, entfernen sperrt sofort und meldet
 * es der App. Die App des Entwicklers ist ein kleiner Server auf diesem Rechner.
 */

let server: Server;
let base = "";
const hooks: { type: string; signature: string | undefined }[] = [];

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      if (req.method === "POST")
        hooks.push({
          type: JSON.parse(body).type,
          signature: req.headers["x-wawisys-signature"] as string | undefined,
        });
      res.writeHead(200, { "Content-Type": "text/html" }).end("<h1>Zurück in der App</h1>");
    });
  });
  await new Promise<void>((done) => server.listen(0, "localhost", done));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => new Promise((done) => server.close(done)));

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Eigene App anlegen, verbinden, nutzen und entfernen", async ({
  page,
  browser,
  playwright,
}, info) => {
  const name = `E2E App ${unique(info)}`;
  await page.goto("/apps");
  await page.getByRole("link", { name: "Eigene Apps" }).click();
  await page.getByRole("link", { name: "Neue App" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Weiterleitungs-Adresse").fill(`${base}/verbunden`);
  await page.locator('input[name="scopes"][value="customers:read"]').check();
  await page.getByRole("button", { name: "App anlegen" }).click();
  // Kundendaten ohne Webhook-Adresse: abgelehnt, die Eingaben bleiben stehen
  await expect(page.getByText(/Trage eine Webhook-Adresse ein/)).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveValue(name);
  await page.getByLabel("Webhook-Adresse").fill(`${base}/webhook`);
  await page.getByLabel("Datenschutzerklärung").fill("https://example.com/datenschutz");
  await page.getByRole("button", { name: "App anlegen" }).click();
  const secret = (await page.getByTestId("client-secret").textContent())!.trim();
  await page.getByRole("link", { name: "Weiter zum Installationslink" }).click();
  const link = (await page.getByTestId("install-url").textContent())!.trim();
  const clientId = new URL(link).searchParams.get("client_id")!;

  // Ohne Anmeldung geht es erst zum Login und merkt sich das Ziel
  const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const guestPage = await guest.newPage();
  await guestPage.goto(`${ADMIN}${new URL(link).pathname}${new URL(link).search}`);
  await expect(guestPage.getByText(/um eine App mit deiner Firma zu verbinden/)).toBeVisible();
  await guest.close();

  // Ablehnen führt ohne Code zurück
  const consent = `/app-verbinden?client_id=${clientId}&state=s%261`;
  await page.goto(consent);
  await expect(
    page.getByText("wawisys hat diese App nicht geprüft", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("Kunden lesen")).toBeVisible();
  await page.screenshot({ path: info.outputPath("zustimmung.png"), fullPage: true });
  await page.getByRole("button", { name: "Ablehnen" }).click();
  await page.waitForURL(/\/verbunden\?/);
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    error: "access_denied",
    state: "s&1",
  });

  await page.goto(consent);
  await page.getByRole("button", { name: "Verbinden" }).click();
  await page.waitForURL(/\/verbunden\?code=/);
  const params = new URL(page.url()).searchParams;
  expect(params.get("state")).toBe("s&1");

  const api = await playwright.request.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const exchange = (client_secret: string) =>
    api.post(`${ADMIN}/api/apps/token`, {
      form: {
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret,
        code: params.get("code")!,
      },
    });
  expect((await exchange("falsch")).status()).toBe(400);
  const granted = await exchange(secret);
  expect(granted.status()).toBe(200);
  const access = await granted.json();
  expect(access).toMatchObject({ token_type: "Bearer", scope: "customers:read" });
  expect(access.webhook_secret).toMatch(/^whsec_/);
  expect((await exchange(secret)).status()).toBe(400);

  const call = (path: string) =>
    api.get(`${ADMIN}/api/v1${path}`, {
      headers: { Authorization: `Bearer ${access.access_token}` },
    });
  expect((await call("/customers?limit=1")).status()).toBe(200);
  expect((await call("/products?limit=1")).status()).toBe(403);

  // Entfernen: sofort gesperrt, die App erfährt es signiert
  await page.goto("/apps");
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row.getByText("Kunden lesen")).toBeVisible();
  acceptNextDialog(page);
  await row.getByRole("button", { name: "Entfernen" }).click();
  await expect(row.getByText("entfernt", { exact: true })).toBeVisible();
  expect((await call("/customers?limit=1")).status()).toBe(401);
  await expect
    .poll(() => hooks.find((h) => h.type === "app.uninstalled")?.signature, { timeout: 30_000 })
    .toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);

  // Aufräumen: App löschen
  await page.goto("/apps/eigene");
  await page.getByRole("link", { name }).click();
  acceptNextDialog(page);
  await page.getByRole("button", { name: "App löschen" }).click();
  await expect(page).toHaveURL(/\/apps\/eigene$/);
  await expect(page.getByText(name)).toHaveCount(0);
  await api.dispose();
});
