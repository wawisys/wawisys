import { expect, test } from "@playwright/test";
import { E2E_PRODUCT } from "./constants";
import {
  acceptNextDialog,
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  openOrder,
  pdfText,
  unique,
} from "./helpers";

/*
 * Abnahme L1 – Lieferschein und Packliste: im Shop bestellen (2 × Testartikel), bezahlt
 * markieren, Lieferschein aus der Bestellung (ohne Preise), dann unter „Packen“ die Bestellung
 * finden und Packliste sowie Lieferscheine als PDF holen. Zum Schluss stornieren.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Lieferschein aus der Bestellung, Packliste und Lieferscheine unter „Packen“", async ({
  page,
}, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);
  const cart = await addTestProductToCart(page);
  await cart.getByRole("button", { name: `${E2E_PRODUCT.title}: eins mehr` }).click();
  await expect(cart.getByRole("definition").last()).toHaveText("44,90 €");
  await cart.getByRole("link", { name: "Zur Kasse" }).click();
  const number = await checkout(page, who);

  await openOrder(page, number);
  const orderId = page.url().split("/").pop()!;
  // Vor der Zahlung noch kein Lieferschein
  await expect(page.getByRole("link", { name: "Lieferschein (PDF)" })).toHaveCount(0);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Zahlung eingegangen" }).click();
  const note = page.getByRole("link", { name: "Lieferschein (PDF)" });
  await expect(note).toBeVisible();

  const single = await page.request.get((await note.getAttribute("href"))!);
  expect(single.status()).toBe(200);
  expect(single.headers()["content-disposition"]).toContain(`Lieferschein-${number}.pdf`);
  const noteText = await pdfText(await single.body());
  expect(noteText).toContain("Lieferschein");
  expect(noteText).toContain(String(number));
  expect(noteText).toContain(who.name);
  expect(noteText).toContain(E2E_PRODUCT.title);
  expect(noteText).toContain("2 Teile");
  expect(noteText).not.toMatch(/€/);

  // Packen: die Bestellung steht in der Liste und ist angehakt
  await page.goto("/bestellungen");
  await page.getByRole("link", { name: "Packen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Packen" })).toBeVisible();
  const box = page.getByRole("checkbox", { name: new RegExp(`^${number} `) });
  await expect(box).toBeChecked();
  await expect(page.getByRole("button", { name: "Packliste drucken (PDF)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lieferscheine drucken (PDF)" })).toBeVisible();

  // Das Formular schickt art und ids per GET – genau diese Bestellung abfragen
  const pick = await page.request.get(`/bestellungen/packen/pdf?art=packliste&ids=${orderId}`);
  expect(pick.status()).toBe(200);
  const pickText = await pdfText(await pick.body());
  expect(pickText).toContain("Packliste");
  expect(pickText).toContain("1 Bestellung · 2 Teile");
  expect(pickText).toMatch(new RegExp(`2\\s+${E2E_PRODUCT.sku}\\s+${E2E_PRODUCT.title}`));
  expect(pickText).toContain(String(number));

  const notes = await page.request.get(`/bestellungen/packen/pdf?art=lieferscheine&ids=${orderId}`);
  expect(notes.status()).toBe(200);
  expect(await pdfText(await notes.body())).toContain(who.name);

  const invalid = await page.request.get("/bestellungen/packen/pdf?art=packliste");
  expect(invalid.status()).toBe(400);
  expect(await invalid.text()).toBe("Bitte mindestens eine Bestellung auswählen.");

  // Aufräumen: stornieren, dann ist sie nicht mehr zu packen
  await openOrder(page, number);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Bestellung stornieren" }).click();
  await expect(page.locator("main header")).toContainText("Storniert");
  const gone = await page.request.get(`/bestellungen/packen/pdf?art=packliste&ids=${orderId}`);
  expect(gone.status()).toBe(404);
});
