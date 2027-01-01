import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { ADMIN, E2E_PRODUCT } from "./constants";
import { blockForeignHosts, buyer, unique } from "./helpers";

/*
 * Abnahme C17 – Preisliste einer Kundengruppe: Vorlage herunterladen, Preise als Datei hochladen
 * (Probelauf, Übernehmen), heruntergeladene Liste enthält sie. Danach dieselbe Gruppe über die
 * REST-API lesen, ändern und einem Kunden zuordnen.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Preisliste der Gruppe per Datei und REST-API", async ({ page, playwright }, info) => {
  const suffix = unique(info);
  const group = `E2E Preisliste ${suffix}`;
  const { sku } = E2E_PRODUCT;

  await page.goto("/kunden/gruppen");
  await page.getByLabel("Name").fill(group);
  await page.getByLabel("Rabatt in %").fill("0");
  await page.getByRole("checkbox", { name: /Preise netto zeigen/ }).check();
  await page.getByRole("button", { name: "Gruppe anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: group })).toBeVisible();
  const groupUrl = new URL(page.url()).pathname;
  const groupId = groupUrl.split("/").pop()!;

  const download = async () => {
    await page.goto(groupUrl);
    const waiting = page.waitForEvent("download");
    await page.getByRole("link", { name: "Preisliste herunterladen" }).click();
    const text = await readFile((await (await waiting).path())!, "utf8");
    return text.split("\r\n").find((l) => l.startsWith(`${sku};`));
  };
  // Vorlage: 20,00 € brutto = 16,81 € netto, noch kein Gruppenpreis
  expect(await download()).toBe(`${sku};${E2E_PRODUCT.title};;16,81;;`);

  // Hochladen: eine gute, eine unbekannte und eine leere Zeile
  await page.getByRole("link", { name: "Preisliste importieren" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "preisliste.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Artikelnummer;Artikel;Normaler Preis netto;Gruppenpreis netto;Staffelpreise",
        `${sku};Test;16,81;10,00;"ab 10: 9,00; ab 20: 50 %"`,
        `GIBT-ES-NICHT-${suffix};Test;1,00;0,50;`,
        "LEER;Test;1,00;;",
      ].join("\n"),
    ),
  });
  await expect(page.getByText(/^2\. Spalten/)).toBeVisible();
  await expect(page.locator("#map-price")).toHaveValue("3");
  await page.getByRole("button", { name: "Probelauf" }).click();
  await expect(page.getByText(/Keine Variante mit der Artikelnummer/)).toBeVisible();
  await expect(page.getByText("Zeile 3", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "1 Zeile übernehmen" }).click();
  await expect(page.getByText(/1 Zeile übernommen, 1 Zeile mit Fehlern/)).toBeVisible();
  await page.getByRole("link", { name: "Zur Gruppe" }).last().click();
  await expect(page.getByText(/10,00\s€\s*statt 16,81\s€/)).toBeVisible();
  expect(await download()).toBe(
    `${sku};${E2E_PRODUCT.title};;16,81;10,00;"ab 10: 9,00; ab 20: 50 %"`,
  );

  // REST-API: Schlüssel mit den Kundenrechten
  await page.goto("/einstellungen/api-schluessel");
  await page.getByLabel("Name").fill(`E2E ${suffix}`);
  for (const scope of ["customers:read", "customers:write"])
    await page.locator(`input[name="scopes"][value="${scope}"]`).check();
  await page.getByRole("button", { name: "Schlüssel erstellen" }).click();
  const command = page.locator("code", { hasText: "Authorization: Bearer" });
  const key = /Bearer ([^"]+)"/.exec((await command.textContent())!)![1]!;
  const api = await playwright.request.newContext({
    extraHTTPHeaders: { Authorization: `Bearer ${key}` },
    storageState: { cookies: [], origins: [] },
  });
  const prices = `${ADMIN}/api/v1/customer-groups/${groupId}/prices`;
  const read = async () => (await (await api.get(prices)).json()).data;
  expect(await read()).toEqual([
    expect.objectContaining({
      sku,
      list_price_gross: 2000,
      price_gross: 1190,
      tiers: [
        { min_quantity: 10, price_gross: 1071 },
        { min_quantity: 20, percent: 50 },
      ],
    }),
  ]);

  // Ein Fehler: nichts wird gespeichert
  const failed = await api.patch(prices, {
    data: { prices: [{ sku, price_gross: 1500 }, { sku: "GIBT-ES-NICHT" }] },
  });
  expect(failed.status()).toBe(422);
  expect((await read())[0].price_gross).toBe(1190);
  const saved = await api.patch(prices, {
    data: { prices: [{ sku, price_gross: 1500, tiers: [] }] },
  });
  expect(await saved.json()).toEqual({ data: { updated: 1 } });
  expect((await read())[0]).toMatchObject({ price_gross: 1500, tiers: [] });

  // Kunde mit Gruppe anlegen, Gruppe wieder entfernen, unbekannte Gruppe abgelehnt
  const created = await api.post(`${ADMIN}/api/v1/customers`, {
    data: { email: buyer(suffix).email, last_name: `Import ${suffix}`, group_id: groupId },
  });
  expect(created.status()).toBe(201);
  const customer = (await created.json()).data;
  expect(customer.group_id).toBe(groupId);
  const url = `${ADMIN}/api/v1/customers/${customer.id}`;
  expect((await (await api.get(url)).json()).data.group_id).toBe(groupId);
  expect((await api.patch(url, { data: { group_id: crypto.randomUUID() } })).status()).toBe(422);
  const cleared = await api.patch(url, { data: { group_id: null } });
  expect((await cleared.json()).data.group_id).toBeNull();

  // Gruppe über die API umbenennen; ohne Schlüssel kein Zugriff
  const renamed = await api.patch(`${ADMIN}/api/v1/customer-groups/${groupId}`, {
    data: { percent: 5 },
  });
  expect((await renamed.json()).data).toMatchObject({ name: group, percent: 5, show_net: true });
  await api.dispose();
  const anonymous = await playwright.request.newContext({
    storageState: { cookies: [], origins: [] },
  });
  expect((await anonymous.get(prices)).status()).toBe(401);
  await anonymous.dispose();
});
