import { expect, test } from "@playwright/test";
import { E2E_BATCH_PRODUCT, MAILPIT } from "./constants";
import {
  acceptNextDialog,
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  unique,
} from "./helpers";

/*
 * Abnahme Phase M – Lagerplatz und Chargen/MHD: Lagerplatz setzen und danach suchen,
 * Chargenpflicht einschalten, zwei Chargen einbuchen (eine abgelaufen). Der Shop verkauft nur
 * die frische; die Charge zeigt die Bestellung in der Rückverfolgung, die abgelaufene wird unter
 * „MHD“ ausgebucht. M3: der Shop zeigt das MHD der nächsten Charge; ein Rückruf sperrt die Charge
 * und schickt eine Kopie an die Firma. Nur Desktop: beide Projekte teilen sich den Testartikel.
 */

test.beforeEach(async ({ context }, info) => {
  test.skip(info.project.name !== "desktop", "Gemeinsamer Testartikel – einmal reicht");
  await blockForeignHosts(context);
});

/** Datum in Deutschland plus `days` Tage als TT.MM.JJJJ */
function day(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60_000);
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

test("Lagerplatz, Chargenpflicht, Verkauf nach MHD, Rückverfolgung, Rückruf, Ausbuchen", async ({
  page,
}, info) => {
  const who = buyer(unique(info));

  // Lagerjournal des Testartikels
  await page.goto(`/lager?q=${E2E_BATCH_PRODUCT.sku}`);
  await page
    .getByRole("link", { name: E2E_BATCH_PRODUCT.title })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Lagerjournal" })).toBeVisible();

  // Lagerplatz: speichert beim Verlassen des Feldes, die Suche findet ihn
  const bin = page.getByLabel("Lagerplatz", { exact: true }).or(page.getByLabel(/^Lagerplatz in/));
  await bin.first().fill("Z-99-1");
  await bin.first().blur();
  await expect(page.getByText("Gespeichert.").first()).toBeVisible();

  // Chargenpflicht einschalten
  await page.getByRole("checkbox", { name: /Chargenpflicht/ }).check();
  await page.getByRole("checkbox", { name: /Datum im Shop zeigen/ }).check();
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByText(/^Chargenpflicht an/)).toBeVisible();
  await page.reload();

  // Zwei Chargen einbuchen: eine seit gestern abgelaufen, eine frische
  for (const [number, mhd, amount] of [
    ["E2E-ALT", day(-1), "2"],
    ["E2E-NEU", day(90), "3"],
  ] as const) {
    await page.getByRole("button", { name: "Buchen" }).first().click();
    const sheet = page.getByRole("dialog", { name: "Bestand buchen" });
    await expect(sheet.getByRole("button", { name: "Wareneingang buchen" })).toBeDisabled();
    await sheet.getByLabel("Charge").fill(number);
    await sheet.getByLabel("MHD").fill(mhd);
    await sheet.getByLabel("Menge").fill(amount);
    await sheet.getByRole("button", { name: "Wareneingang buchen" }).click();
    await expect(sheet).toBeHidden();
  }
  const batches = page.locator("section, div").filter({
    has: page.getByRole("heading", { name: "Chargen und MHD" }),
  });
  await expect(batches.getByRole("link", { name: /E2E-ALT.*abgelaufen/ }).first()).toBeVisible();
  await expect(batches.getByRole("link", { name: /E2E-NEU/ }).first()).toBeVisible();

  await page.goto(`/lager?q=Z-99-1`);
  await expect(
    page.getByText(E2E_BATCH_PRODUCT.sku).filter({ visible: true }).first(),
  ).toBeVisible();

  // Shop: nur die frische Charge ist verkäuflich, ihr MHD steht am Artikel
  await addTestProductToCart(page, E2E_BATCH_PRODUCT.slug);
  await expect(page.getByText(`Mindestens haltbar bis ${day(90)}`)).toBeVisible();
  const number = await checkout(page, who);

  // Rückverfolgung der frischen Charge nennt die Bestellung
  await page.goto("/lager/mhd");
  await expect(page.getByRole("heading", { level: 1, name: "MHD" })).toBeVisible();
  await page.goto(`/lager?q=${E2E_BATCH_PRODUCT.sku}`);
  await page
    .getByRole("link", { name: E2E_BATCH_PRODUCT.title })
    .filter({ visible: true })
    .first()
    .click();
  await page
    .getByRole("link", { name: /E2E-NEU/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Charge E2E-NEU" })).toBeVisible();
  await expect(page.getByText("1 Stück in 1 Bestellung", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(`^${number}\\b`) })).toBeVisible();

  // Rückruf: Text ist vorbefüllt, sperrt die Charge; die Kopie geht an die Firma. Bestellungen
  // im Testshop sind Testbestellungen und bekommen keine Rückruf-Mail.
  await expect(page.getByLabel("Betreff")).toHaveValue(/Rückruf von „E2E Chargenkaffee“/);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Rückruf senden und Charge sperren" }).click();
  await expect(page.getByText(/^Rückruf gesendet an 0 Adressen/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^Gesperrt seit/)).toBeVisible();
  await expect(page.getByText(/^Schon gesendet/)).toBeVisible();
  await expect
    .poll(
      async () => {
        const response = await fetch(
          `${MAILPIT}/api/v1/search?query=${encodeURIComponent('subject:"Kopie: Wichtig: Rückruf"')}&limit=5`,
        );
        const { messages } = (await response.json()) as { messages: { Subject: string }[] };
        return messages.some((m) => m.Subject.includes("Charge E2E-NEU"));
      },
      { message: "Kopie des Rückrufs", timeout: 30_000 },
    )
    .toBe(true);

  // MHD-Übersicht: die abgelaufene Charge ausbuchen
  await page.goto("/lager/mhd");
  const row = page.getByRole("listitem").filter({ hasText: "E2E-ALT" });
  await expect(row.getByText("abgelaufen")).toBeVisible();
  acceptNextDialog(page);
  await row.getByRole("button", { name: "Ausbuchen" }).click();
  await expect(page.getByText(/^Charge ausgebucht/)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "E2E-ALT" })).toHaveCount(0);
});
