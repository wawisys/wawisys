import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { ADMIN } from "./constants";
import { acceptNextDialog, blockForeignHosts, unique } from "./helpers";

/*
 * Abnahme F2 – Seite einer App in der Verwaltung: Zustimmung nennt die Domain, nach dem Verbinden
 * steht „Apps“ im Menü, die Seite läuft im abgeschotteten iFrame. Die App prüft den Ausweis mit
 * ihrem Geheimnis, zeigt Hinweis und Rückfrage und öffnet einen Bereich der Verwaltung. Nach dem
 * Entfernen ist die Seite weg.
 */

let server: Server;
let base = "";
let sessionSecret = "";

const PAGE = `<!doctype html><html lang="de"><meta charset="utf-8"><title>Kasse</title>
<script src="${ADMIN}/app-bridge.js"></script>
<body style="margin:0;font-family:sans-serif"><h1>Kassenabgleich</h1>
<p id="wer">lädt</p><p id="antwort"></p>
<button id="hinweis">Hinweis</button><button id="frage">Frage</button>
<button id="verboten">Team</button><button id="weiter">Bestellungen</button>
<div style="height:900px"></div>
<script>
const out = document.getElementById("antwort");
wawisys.token().then((t) => fetch("/pruefen", { method: "POST", body: t })).then((r) => r.text())
  .then((t) => (document.getElementById("wer").textContent = t));
hinweis.onclick = () => wawisys.toast("Abgleich fertig", "success");
frage.onclick = async () => (out.textContent = "Antwort " + (await wawisys.confirm("Weiter?")));
verboten.onclick = () => wawisys.navigate("/einstellungen/team").catch((e) => (out.textContent = e.message));
weiter.onclick = () => wawisys.navigate("/bestellungen");
</script></body></html>`;

function check(token: string): string {
  const [head, body, mac] = token.split(".") as [string, string, string];
  const good = createHmac("sha256", sessionSecret).update(`${head}.${body}`).digest("base64url");
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  return mac === good && claims.exp * 1000 > Date.now() && claims.tenant_id
    ? "Ausweis gültig"
    : "Ausweis falsch";
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const html = req.url === "/seite" ? PAGE : req.url === "/pruefen" ? check(body) : "<p>ok";
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
    });
  });
  await new Promise<void>((done) => server.listen(0, "localhost", done));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => new Promise((done) => server.close(done)));

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("App mit eigener Seite verbinden, öffnen und entfernen", async ({ page }, info) => {
  const name = `E2E Seite ${unique(info)}`;
  await page.goto("/apps/eigene/neu");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Weiterleitungs-Adresse").fill(`${base}/verbunden`);
  await page.locator('input[name="scopes"][value="products:read"]').check();
  await page.getByLabel("Seite in der Verwaltung").fill(`${ADMIN}/mehr`);
  await page.getByRole("button", { name: "App anlegen" }).click();
  await expect(page.getByText(/auf deiner eigenen Domain liegen/)).toBeVisible();
  await page.getByLabel("Seite in der Verwaltung").fill(`${base}/seite`);
  await page.getByRole("button", { name: "App anlegen" }).click();
  const secret = (await page.getByTestId("client-secret").textContent())!.trim();
  await page.getByRole("link", { name: "Weiter zum Installationslink" }).click();
  const link = new URL((await page.getByTestId("install-url").textContent())!.trim());

  await page.goto(`${link.pathname}${link.search}`);
  await expect(page.getByText(/eigene Seite in deiner Verwaltung/)).toContainText(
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

  await page.goto("/apps");
  if (info.project.name === "desktop")
    await expect(
      page.getByRole("navigation").getByRole("link", { name: "Apps", exact: true }),
    ).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: name });
  await row.getByRole("link", { name: "Öffnen" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const element = page.locator(`iframe[title="${name}"]`);
  const app = page.frameLocator(`iframe[title="${name}"]`);
  await expect(app.getByText("Ausweis gültig")).toBeVisible();
  // Der Rahmen wächst mit dem Inhalt
  await expect.poll(async () => (await element.boundingBox())!.height).toBeGreaterThan(900);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await app.getByRole("button", { name: "Hinweis" }).click();
  await expect(page.getByText(`${name}: Abgleich fertig`)).toBeVisible();
  await page.screenshot({ path: info.outputPath("app-seite.png") });
  acceptNextDialog(page);
  await app.getByRole("button", { name: "Frage" }).click();
  await expect(app.getByText("Antwort true")).toBeVisible();
  await app.getByRole("button", { name: "Team" }).click();
  await expect(app.getByText("invalid_path")).toBeVisible();
  const url = page.url();
  await app.getByRole("button", { name: "Bestellungen" }).click();
  await expect(page).toHaveURL(/\/bestellungen$/);

  await page.goto("/apps");
  acceptNextDialog(page);
  await row.getByRole("button", { name: "Entfernen" }).click();
  await expect(row.getByText("entfernt", { exact: true })).toBeVisible();
  await expect(row.getByRole("link", { name: "Öffnen" })).toHaveCount(0);
  await page.goto(url);
  await expect(page.locator("iframe")).toHaveCount(0);

  await page.goto("/apps/eigene");
  await page.getByRole("link", { name }).click();
  acceptNextDialog(page);
  await page.getByRole("button", { name: "App löschen" }).click();
  await expect(page).toHaveURL(/\/apps\/eigene$/);
});
