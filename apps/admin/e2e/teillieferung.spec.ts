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
  waitForMail,
} from "./helpers";

/*
 * Abnahme „Versand ausbauen“ – Teillieferung: 3 × Testartikel per Vorkasse, bezahlt markieren,
 * erst 1 Stück versenden (Status bleibt „bezahlt“, Mail mit dem, was noch folgt, Lieferschein der
 * Sendung, kein Storno mehr), dann den Rest – jetzt ist die Bestellung versendet, die Rechnung
 * kommt mit der Mail zur letzten Sendung.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Teillieferung: erst ein Teil, dann der Rest mit Rechnung", async ({ page }, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);
  const cart = await addTestProductToCart(page);
  await cart.getByRole("button", { name: `${E2E_PRODUCT.title}: eins mehr` }).click();
  await cart.getByRole("button", { name: `${E2E_PRODUCT.title}: eins mehr` }).click();
  await cart.getByRole("link", { name: "Zur Kasse" }).click();
  const number = await checkout(page, who);

  await openOrder(page, number);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Zahlung eingegangen" }).click();

  // Erster Teil: 1 von 3
  await page.getByText("Teilweise versenden", { exact: true }).click();
  const quantity = page.getByRole("spinbutton", { name: new RegExp(E2E_PRODUCT.title) });
  await expect(quantity).toHaveValue("3");
  await expect(page.getByText("3 von 3 offen")).toBeVisible();
  await quantity.fill("1");
  await page.locator("#partial-tracking").fill("TEIL1");
  await page.getByRole("button", { name: "Diese Mengen versenden" }).click();
  await expect(
    page.getByText(/^Teillieferung 1 gespeichert – der Kunde bekommt eine Mail/),
  ).toBeVisible();

  await page.reload();
  await expect(page.getByText("Teilweise versendet").first()).toBeVisible();
  const shipments = page.locator("#sendungen");
  await expect(shipments.getByText("Teillieferung 1", { exact: true })).toBeVisible();
  await expect(shipments.getByText(`1 × ${E2E_PRODUCT.title}`)).toBeVisible();
  await expect(page.getByText(/^Stornieren geht nicht mehr/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Bestellung stornieren" })).toHaveCount(0);

  const partialMail = await waitForMail(
    who.email,
    new RegExp(`^(\\[Test\\] )?Ein Teil deiner Bestellung ${number} ist unterwegs$`),
  );
  expect(partialMail.text).toContain("Sendungsnummer: TEIL1");
  expect(partialMail.text).toContain(
    `Folgt noch in einer weiteren Sendung: 2 × ${E2E_PRODUCT.title}`,
  );
  expect(partialMail.text).toContain("Die Rechnung schicken wir dir mit der letzten Sendung.");

  // Lieferschein der ersten Sendung
  const note = shipments.getByRole("link", { name: "Lieferschein Teillieferung 1 (PDF)" });
  const pdf = await page.request.get((await note.getAttribute("href"))!);
  expect(pdf.status()).toBe(200);
  const text = await pdfText(await pdf.body());
  expect(text).toContain("Lieferschein – Teillieferung 1");
  expect(text).toContain("TEIL1");
  expect(text).toContain(`Folgt noch in einer weiteren Sendung: 2 × ${E2E_PRODUCT.title}`);

  // Rest: 2 Stück – damit ist die Bestellung versendet
  await expect(quantity).toHaveValue("2");
  await page.locator("#partial-tracking").fill("TEIL2");
  await page.getByRole("button", { name: "Diese Mengen versenden" }).click();
  // Das Formular weicht der versendeten Bestellung
  await expect(shipments.getByText("Letzte Sendung", { exact: true })).toBeVisible();
  await expect(page.getByText("Teilweise versendet")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Diese Mengen versenden" })).toHaveCount(0);

  const finalMail = await waitForMail(
    who.email,
    new RegExp(`^(\\[Test\\] )?Deine Bestellung ${number} ist unterwegs$`),
  );
  expect(finalMail.text).toContain(
    `Die letzte Sendung zu deiner Bestellung ${number} ist unterwegs`,
  );
  expect(finalMail.text).toContain(`Im Paket: 2 × ${E2E_PRODUCT.title}`);
  expect(finalMail.text).toContain("Sendungsnummer: TEIL2");
  expect(finalMail.text).toContain("Deine Rechnung findest du im Anhang.");
  await page.reload();
  await expect(page.getByRole("link", { name: /^Rechnung .+ \(PDF\)$/ })).toBeVisible();
});
