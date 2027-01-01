import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { ADMIN, E2E_PRODUCT } from "./constants";
import { blockForeignHosts, buyer, unique } from "./helpers";

/*
 * Abnahme C18 – Kunden per Datei einer Gruppe zuordnen (Probelauf, Übernehmen), der Kundenexport
 * nennt die Gruppe. Danach dieselbe Gruppe über die Claude-Anbindung lesen und ändern.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Kunden zuordnen per Datei und über Claude", async ({ page, playwright }, info) => {
  const suffix = unique(info);
  const group = `E2E Zuordnung ${suffix}`;
  const { email } = buyer(suffix);

  await page.goto("/kunden/gruppen");
  await page.getByLabel("Name").fill(group);
  await page.getByLabel("Rabatt in %").fill("0");
  await page.getByRole("button", { name: "Gruppe anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: group })).toBeVisible();
  const groupId = new URL(page.url()).pathname.split("/").pop()!;

  await page.goto("/einstellungen/api-schluessel");
  await page.getByLabel("Name").fill(`E2E ${suffix}`);
  for (const scope of ["customers:read", "customers:write"])
    await page.locator(`input[name="scopes"][value="${scope}"]`).check();
  await page.getByRole("button", { name: "Schlüssel erstellen" }).click();
  const command = page.locator("code", { hasText: "Authorization: Bearer" });
  const key = /Bearer ([^"]+)"/.exec((await command.textContent())!)![1]!;
  const api = await playwright.request.newContext({
    extraHTTPHeaders: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json, text/event-stream",
    },
    storageState: { cookies: [], origins: [] },
  });
  const created = await api.post(`${ADMIN}/api/v1/customers`, {
    data: { email, last_name: `Zuordnung ${suffix}` },
  });
  expect(created.status()).toBe(201);
  const customer = (await created.json()).data as { id: string; number: number };
  const groupOf = async () =>
    (await (await api.get(`${ADMIN}/api/v1/customers/${customer.id}`)).json()).data.group_id;

  // Datei: ein Kunde, eine unbekannte Nummer, eine leere Zeile
  await page.goto("/kunden/gruppen");
  await page.getByRole("link", { name: "Zuordnung importieren" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "kunden.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Kundennummer;Nachname;E-Mail;Kundengruppe",
        `${customer.number};Test;${email};${group}`,
        `2000000000;Test;;${group}`,
        "10001;Test;;",
      ].join("\n"),
    ),
  });
  await expect(page.locator("#map-group")).toHaveValue("3");
  await page.getByRole("button", { name: "Probelauf" }).click();
  await expect(page.getByText(/Keinen Kunden mit der Kundennummer 2000000000/)).toBeVisible();
  expect(await groupOf()).toBeNull();
  await page.getByRole("button", { name: "1 Zeile übernehmen" }).click();
  await expect(page.getByText(/1 Zeile übernommen, 1 Zeile mit Fehlern/)).toBeVisible();
  expect(await groupOf()).toBe(groupId);

  // Der Export nennt die Gruppe und taugt damit als Vorlage
  await page.goto("/kunden/gruppen/zuordnen");
  const waiting = page.waitForEvent("download");
  await page.getByRole("link", { name: "Kunden exportieren" }).click();
  const text = await readFile((await (await waiting).path())!, "utf8");
  expect(text.split("\r\n")[0]).toMatch(/;Kundengruppe$/);
  expect(text.split("\r\n").find((l) => l.startsWith(`${customer.number};`))).toMatch(
    new RegExp(`;${group}$`),
  );

  // Claude: Preis setzen und lesen, Fehler speichern nichts, Kunde wieder heraus
  const call = async (name: string, args: object) => {
    const response = await api.post(`${ADMIN}/mcp`, {
      data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    });
    expect(response.status()).toBe(200);
    const body = await response.text();
    const json = body.startsWith("{") ? body : /^data: (.+)$/m.exec(body)![1]!;
    return JSON.parse(json).result as {
      isError?: boolean;
      content: { text: string }[];
      structuredContent: Record<string, unknown>;
    };
  };
  const { sku } = E2E_PRODUCT;
  const set = await call("wawisys_set_group_prices", {
    id: groupId,
    prices: [{ sku, price_gross: 1500 }],
  });
  expect(set.structuredContent).toEqual({ updated: 1, without_effect: [] });
  const failed = await call("wawisys_set_group_prices", {
    id: groupId,
    prices: [
      { sku, price_gross: 900 },
      { sku: `GIBT-ES-NICHT-${suffix}`, price_gross: 1 },
    ],
  });
  expect(failed.isError).toBe(true);
  const read = await call("wawisys_list_customer_groups", { id: groupId });
  expect(read.structuredContent).toMatchObject({
    count: 1,
    groups: [{ name: group, customers: 1, fixed_prices: 1 }],
    prices: [{ sku, price_gross: 1500 }],
  });
  expect(read.content[0]!.text).not.toContain(email);
  const removed = await call("wawisys_assign_customer_group", {
    group_id: null,
    customers: [email],
  });
  expect(removed.structuredContent).toMatchObject({ updated: 1 });
  expect(await groupOf()).toBeNull();
  await api.dispose();
});
