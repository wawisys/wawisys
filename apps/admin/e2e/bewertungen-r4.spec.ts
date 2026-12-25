import { expect, test, type Page } from "@playwright/test";
import { E2E_PRODUCT, SHOP } from "./constants";
import { makeReviewRequestDue } from "./db";
import {
  acceptNextDialog,
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  linkFrom,
  openOrder,
  openSection,
  unique,
  waitForMail,
} from "./helpers";

/*
 * Abnahme R4 – Kundenfragen und Shopbewertungen: Frage stellen → per Mail bestätigen → im Admin
 * unter „Kundenfragen“ antworten → Mail an den Fragenden und Anzeige im Reiter „Fragen“;
 * Shopbewertung über die Bitte um Bewertung, Anzeige auf der Seite „Alle Bewertungen“.
 * Fragen hängen am Testartikel und verschwinden mit ihm; der Teardown stellt die Einstellungen her.
 */

const PRODUCT_PAGE = `${SHOP}/produkt/${E2E_PRODUCT.slug}`;

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

async function enableReviews(page: Page) {
  await openSection(page, "Einstellungen");
  await page.getByRole("main").getByRole("link", { name: "Bewertungen", exact: true }).click();
  await page.getByRole("checkbox", { name: "Bewertungen im Shop zeigen und annehmen" }).check();
  await page.getByLabel("Wer darf bewerten?").selectOption("buyers");
  await page.getByLabel("Veröffentlichen").selectOption("instant");
  await page
    .getByRole("checkbox", { name: "Nach dem Versand per Mail um eine Bewertung bitten" })
    .check();
  await page.getByLabel("Tage nach dem Versand").fill("3");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("alert").or(page.getByRole("status")).first()).toBeVisible();
}

test("R4: Frage stellen, bestätigen, im Admin antworten – Mail und Anzeige im Shop", async ({
  page,
}, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);
  const question = `E2E Ist der Stoff waschbar ${suffix}?`;
  const answer = `Ja, bei 30 Grad. ${suffix}`;
  await enableReviews(page);

  // Reiter „Fragen“ auf der Produktseite
  await page.goto(PRODUCT_PAGE);
  await page
    .getByRole("navigation", { name: "Bereiche" })
    .getByRole("link", { name: /^Fragen/ })
    .click();
  await page.waitForURL(/reiter=fragen/);
  await expect(page.getByText(/Fragen erscheinen hier, sobald der Shop/)).toBeVisible();
  const ask = page.getByRole("button", { name: "Frage stellen" });
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    await ask.click();
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });

  // Zu kurz: Fehlermeldung, Eingaben bleiben
  await dialog.getByLabel("Deine Frage").fill("Kurz?");
  await dialog.getByRole("textbox", { name: /^Name/ }).fill(who.name);
  await dialog.getByRole("textbox", { name: /^E-Mail/ }).fill(who.email);
  await dialog.getByRole("checkbox", { name: /einverstanden/ }).check();
  await dialog.getByRole("button", { name: "Frage absenden" }).click();
  await expect(dialog.getByText("Bitte schreib mindestens 10 Zeichen.")).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: /^Name/ })).toHaveValue(who.name);

  await dialog.getByLabel("Deine Frage").fill(question);
  await dialog.getByRole("checkbox", { name: /einverstanden/ }).check();
  await dialog.getByRole("button", { name: "Frage absenden" }).click();
  await expect(dialog.getByRole("heading", { name: "Fast geschafft" })).toBeVisible();

  // Bestätigen per Link und Knopf
  const confirm = await waitForMail(who.email, /^Bitte bestätige deine Frage/);
  await page.goto(linkFrom(confirm, /\/bewertungen\/frage\/[\w-]+/));
  await expect(page.getByText(question)).toBeVisible();
  await page.getByRole("button", { name: "Frage bestätigen" }).click();
  await page.waitForURL(/reiter=fragen&bewertung=frage/);
  await expect(page.getByText(/^Danke! Deine Frage ist bestätigt/)).toBeVisible();
  // Noch ohne Antwort: nicht im Shop
  await expect(page.getByText(question)).toHaveCount(0);

  // Admin: Bewertungen → Kundenfragen → antworten
  await openSection(page, "Bewertungen");
  await page.getByRole("link", { name: /Kundenfragen/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Kundenfragen" })).toBeVisible();
  const card = page.getByRole("main").getByRole("listitem").filter({ hasText: question });
  await expect(card).toContainText("Offen");
  await expect(card).toContainText(who.email);
  await card.getByRole("textbox", { name: /^Antwort/ }).fill(answer);
  await card.getByRole("button", { name: "Antworten" }).click();
  await expect(card).toContainText("Im Shop");
  await expect(card.getByText(answer)).toBeVisible();

  // Mail an den Fragenden, Anzeige im Reiter „Fragen“
  const mail = await waitForMail(who.email, /hat deine Frage beantwortet$/);
  expect(mail.text).toContain(answer);
  await page.goto(linkFrom(mail, /\/produkt\/[\w-]+\?reiter=fragen/));
  const shown = page.getByRole("listitem").filter({ hasText: question });
  await expect(shown).toBeVisible();
  await expect(shown.getByText(answer)).toBeVisible();
  await expect(shown.getByText(/^Antwort von/)).toBeVisible();
});

test("R4: Shopbewertung über die Bitte um Bewertung, Seite „Alle Bewertungen“", async ({
  page,
}, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);
  const body = `E2E Schnell geliefert, gut verpackt ${suffix}.`;
  await enableReviews(page);

  // Bestellung mit Häkchen, bezahlt, versendet; Bitte um Bewertung sofort fällig
  const cart = await addTestProductToCart(page);
  await cart.getByRole("link", { name: "Zur Kasse" }).click();
  const number = await checkout(page, who, { reviewConsent: true });
  await openOrder(page, number);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Zahlung eingegangen" }).click();
  await page.getByRole("button", { name: "Als versendet markieren" }).click();
  await expect(page.getByText("Als versendet markiert")).toBeVisible();
  await expect.poll(() => makeReviewRequestDue(who.email)).toBe(1);
  const request = await waitForMail(who.email, /^Wie gefällt dir deine Bestellung/);
  expect(request.text).toContain("auch uns als Shop bewerten");

  // Seite aus der Mail: freiwilliger Block für den Shop
  await page.goto(linkFrom(request, /\/bewerten\/[\w-]+/));
  const block = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: /^Wie war dein Einkauf bei/ }),
  });
  await expect(block).toBeVisible();
  await expect(block.getByLabel(/^Fotos/)).toHaveCount(0);
  await block.getByRole("radio", { name: /^4 Sterne/ }).click();
  await block.getByLabel("Wie waren Service und Versand?").fill(body);
  await block.getByRole("checkbox", { name: /Nutzungsbedingungen/ }).check();
  await block.getByRole("button", { name: "Bewertung absenden" }).click();
  await expect(block.getByText(/Danke für deine Bewertung/)).toBeVisible();
  await page.reload();
  await expect(block.getByText("Schon bewertet – danke!")).toBeVisible();

  // Seite „Alle Bewertungen“, Reiter Shop
  await page.goto(`${SHOP}/bewertungen`);
  await expect(page.getByRole("heading", { level: 1, name: "Bewertungen" })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Bereiche" })
    .getByRole("link", { name: /^Shop/ })
    .click();
  await page.waitForURL(/art=shop/);
  const shown = page.getByRole("listitem").filter({ hasText: body });
  await expect(shown).toBeVisible();
  await expect(shown).toContainText("Verifizierter Kauf");
  await expect(page.getByRole("button", { name: "Shop bewerten" })).toBeVisible();
  await page.getByText("So prüfen wir Bewertungen").click();
  await expect(page.getByText(/die bei uns bestellt haben/)).toBeVisible();

  // Reiter „Shop“ auf der Produktseite
  await page.goto(`${PRODUCT_PAGE}?reiter=shop`);
  await expect(page.getByRole("listitem").filter({ hasText: body })).toBeVisible();
  await expect(page.getByRole("link", { name: "Alle Shopbewertungen" })).toBeVisible();

  // Admin: Filter Art → Shopbewertungen
  await page.goto("/bewertungen?art=shop");
  const card = page.getByRole("main").getByRole("listitem").filter({ hasText: body });
  await expect(card).toContainText("Shopbewertung (Service, Versand)");
});
