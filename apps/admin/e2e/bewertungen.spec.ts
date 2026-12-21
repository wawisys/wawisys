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
  testPng,
  unique,
  waitForMail,
} from "./helpers";

/*
 * Abnahme R1–R3 – Bewertungen: einschalten; Bestellung, mit Foto bewerten, bestätigen;
 * „Nach dem Versand per Mail um eine Bewertung bitten“; filtern, verschlagworten, öffentlich
 * antworten; eigene Frage; melden und unter „Gemeldet“ entscheiden; CSV-Import und -Export.
 * Die Einstellungen des Demo-Shops stellt der Teardown wieder her.
 */

const PRODUCT_PAGE = `${SHOP}/produkt/${E2E_PRODUCT.slug}`;

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

/** Einstellungen → Bewertungen: an, nur Käufer, Veröffentlichen wie gewünscht, Bitte per Mail an */
async function enableReviews(page: Page, publish: "instant" | "review") {
  await openSection(page, "Einstellungen");
  await page.getByRole("main").getByRole("link", { name: "Bewertungen", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bewertungen" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Bewertungen im Shop zeigen und annehmen" }).check();
  await page.getByLabel("Wer darf bewerten?").selectOption("buyers");
  await page.getByLabel("Veröffentlichen").selectOption(publish);
  await page
    .getByRole("checkbox", { name: "Nach dem Versand per Mail um eine Bewertung bitten" })
    .check();
  await page.getByLabel("Tage nach dem Versand").fill("3");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("alert").or(page.getByRole("status")).first()).toBeVisible();
}

/** Bewertung über die Produktseite (Formular im Dialog) */
async function writeReview(
  page: Page,
  review: { title: string; body: string; name: string; email: string; photo?: boolean },
) {
  await page.goto(PRODUCT_PAGE);
  await page.getByRole("button", { name: "Bewertung schreiben" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /^5 Sterne/ }).click();
  await dialog.getByLabel("Überschrift (optional)").fill(review.title);
  await dialog.getByLabel("Deine Erfahrung").fill(review.body);
  if (review.photo)
    await dialog.getByLabel(/^Fotos/).setInputFiles({
      name: "foto.png",
      mimeType: "image/png",
      buffer: testPng(),
    });
  await dialog.getByRole("textbox", { name: /^Name/ }).fill(review.name);
  await dialog.getByRole("textbox", { name: /^E-Mail/ }).fill(review.email);
  await dialog.getByRole("checkbox", { name: /Nutzungsbedingungen/ }).check();
  await dialog.getByRole("button", { name: "Bewertung absenden" }).click();
  await expect(dialog.getByRole("heading", { name: "Fast geschafft" })).toBeVisible();
}

test("R1/R2: kaufen, mit Foto bewerten, bestätigen, freigeben, verschlagworten, filtern, antworten; Bitte per Mail", async ({
  page,
}, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);
  const title = `E2E Passt gut ${suffix}`;
  const tag = `E2E Passform ${suffix}`;
  await enableReviews(page, "review");

  // Bestellung mit Häkchen für die Bitte um Bewertung, bezahlt und versendet
  const cart = await addTestProductToCart(page);
  await cart.getByRole("link", { name: "Zur Kasse" }).click();
  const number = await checkout(page, who, { reviewConsent: true });
  await openOrder(page, number);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Zahlung eingegangen" }).click();
  await page.getByRole("button", { name: "Als versendet markieren" }).click();
  await expect(page.getByText("Als versendet markiert")).toBeVisible();

  // Bitte um Bewertung: statt 3 Tagen sofort fällig – Mail mit Link zum Formular
  await expect.poll(() => makeReviewRequestDue(who.email)).toBe(1);
  const request = await waitForMail(who.email, /^Wie gefällt dir deine Bestellung/);
  await page.goto(linkFrom(request, /\/bewerten\/[\w-]+/));
  await expect(
    page.getByRole("heading", { level: 1, name: "Wie zufrieden bist du?" }),
  ).toBeVisible();
  await expect(page.getByText(E2E_PRODUCT.title).first()).toBeVisible();

  // Bewertung mit Foto über die Produktseite, Bestätigung per Mail
  await writeReview(page, {
    title,
    body: "Sitzt gut, Stoff fühlt sich hochwertig an. Gerne wieder.",
    name: who.name,
    email: who.email,
    photo: true,
  });
  const confirm = await waitForMail(who.email, /^Bitte bestätige deine Bewertung/);
  await page.goto(linkFrom(confirm, /\/bewertung\/bestaetigen\/[\w-]+/));
  await page.getByRole("button", { name: "Bewertung bestätigen" }).click();
  await page.waitForURL(/\/produkt\/e2e-testartikel\?bewertung=/);

  // Verwaltung: zur Prüfung, mit Foto und „Verifizierter Kauf“ → veröffentlichen
  await openSection(page, "Bewertungen");
  await page
    .getByRole("navigation", { name: "Status" })
    .getByRole("link", { name: /Zur Prüfung/ })
    .click();
  const card = page.getByRole("main").getByRole("listitem").filter({ hasText: title });
  await expect(card).toContainText("Verifizierter Kauf");
  await expect(card.getByRole("img", { name: "Foto zur Bewertung" })).toBeVisible();
  await card.getByRole("button", { name: "Veröffentlichen" }).click();
  await expect(card.getByRole("button", { name: "Veröffentlichen" })).toBeHidden();
  await page.goto("/bewertungen");
  await expect(card).toContainText("Veröffentlicht");

  // Verschlagworten (Massenaktion) und danach filtern
  await card.getByRole("checkbox", { name: /^Bewertung von .* auswählen$/ }).check();
  await page.getByLabel("Mit Auswahl").selectOption("addTag");
  const bulk = page.locator("form#auswahl");
  await bulk.getByRole("combobox", { name: "Schlagwort" }).fill(tag);
  await bulk.getByRole("button", { name: "Ausführen" }).click();
  await expect(card).toContainText(`# ${tag}`);
  // Filter (Formular über der Liste), nicht die Massenaktion
  await page.locator('select[name="schlagwort"]').selectOption(tag);
  await page.getByRole("checkbox", { name: "Nur mit Foto" }).check();
  await page.getByRole("button", { name: "Filtern" }).click();
  await expect(page).toHaveURL(/schlagwort=/);
  await expect(
    page
      .getByRole("main")
      .getByRole("listitem")
      .filter({ hasText: /E2E Passt gut/ }),
  ).toHaveCount(1);

  // Öffentlich antworten
  // Nach dem Filtern lädt die Seite neu; ein Klick vor der Hydrierung verpufft
  const answer = card.getByLabel("Antwort (im Shop sichtbar)");
  await expect(async () => {
    await card.getByRole("button", { name: "Öffentlich antworten" }).click();
    await expect(answer).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await answer.fill(`Danke für dein Lob! ${suffix}`);
  await card.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(card.getByText(`Danke für dein Lob! ${suffix}`)).toBeVisible();

  // Shop zeigt Bewertung, Foto und Antwort
  await page.goto(PRODUCT_PAGE);
  const shown = page.getByRole("listitem").filter({ hasText: title });
  await expect(shown).toBeVisible();
  await expect(shown.getByText(`Danke für dein Lob! ${suffix}`)).toBeVisible();
  await expect(shown.getByText(/^Antwort von/)).toBeVisible();
});

/** Kleine CSV im Judge.me-Format (Spalten wie dessen Export) */
function judgeMeCsv(rows: { title: string; body: string; email: string; name: string }[]) {
  const head =
    "title,body,rating,review_date,source,curated,reviewer_name,reviewer_email,product_id,product_handle,reply,reply_date,picture_urls,verified_purchase";
  const quote = (v: string) => `"${v.replaceAll('"', '""')}"`;
  return [
    head,
    ...rows.map((r) =>
      [
        quote(r.title),
        quote(r.body),
        "4",
        "2026-10-01 10:00:00 UTC",
        "web",
        "ok",
        quote(r.name),
        r.email,
        "",
        E2E_PRODUCT.slug,
        "",
        "",
        "",
        "false",
      ].join(","),
    ),
  ].join("\n");
}

test("R3: eigene Frage, CSV-Import, melden und unter „Gemeldet“ entscheiden, CSV-Export", async ({
  page,
}, info) => {
  const suffix = unique(info);
  const question = `E2E Passt die Größe ${suffix}?`;
  const imported = `E2E Importiert ${suffix}`;
  await enableReviews(page, "instant");

  // Eigene Frage
  await page.getByRole("link", { name: "Eigene Fragen" }).click();
  // Formular „Neue Frage“ – darüber stehen die vorhandenen Fragen mit eigenen Formularen
  const form = page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Frage anlegen" }) });
  await form.getByRole("textbox", { name: "Frage" }).fill(question);
  await form.locator('select[name="kind"]').selectOption("choice");
  await form.getByLabel(/^Antworten – eine je Zeile/).fill("Ja\nNein");
  await form.getByRole("button", { name: "Frage anlegen" }).click();
  await expect(page.getByText(question)).toBeVisible();

  // CSV-Import im Judge.me-Format
  await page.goto("/bewertungen/umzug");
  await page.locator('input[type="file"]').setInputFiles({
    name: "judgeme.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      judgeMeCsv([
        {
          title: imported,
          body: "Aus dem alten Shop übernommen, alles bestens.",
          email: `e2e-import-${suffix.toLowerCase()}@wawisys.test`,
          name: "E2E Altkunde",
        },
      ]),
    ),
  });
  await page.waitForURL(/\/bewertungen\/umzug\/[0-9a-f-]{36}/);
  const source = page.getByLabel("Übernommen von");
  if (!(await source.inputValue())) await source.fill("Judge.me");
  await page.getByRole("button", { name: "Probelauf" }).click();
  await expect(page.getByText("Alle Bewertungen passen zu einem Artikel.")).toBeVisible();
  await page.getByRole("button", { name: "3. Import starten" }).click();
  await expect(async () => {
    await page.reload();
    await expect(page.getByText("Alle Bewertungen übernommen.")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });

  // Shop: übernommene Bewertung sichtbar, eigene Frage im Formular
  await page.goto(PRODUCT_PAGE);
  const shown = page.getByRole("listitem").filter({ hasText: imported });
  await expect(shown).toContainText("Übernommen von");
  await page.getByRole("button", { name: "Bewertung schreiben" }).click();
  await expect(page.getByRole("dialog").getByText(question)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Schließen" }).first().click();

  // Melden
  await shown.getByRole("button", { name: "Melden" }).click();
  await shown.getByLabel("Grund").selectOption("Werbung oder Spam");
  await shown.getByLabel("Was genau ist das Problem? (optional)").fill("E2E-Testmeldung");
  await shown.getByRole("checkbox", { name: /Angaben richtig und vollständig/ }).check();
  await shown.getByRole("button", { name: "Meldung senden" }).click();
  await expect(shown.getByRole("button", { name: "Meldung senden" })).toBeHidden();

  // Verwaltung: „Gemeldet“ → bleibt sichtbar, mit Begründung
  await openSection(page, "Bewertungen");
  await page
    .getByRole("navigation", { name: "Status" })
    .getByRole("link", { name: /Gemeldet/ })
    .click();
  const card = page.getByRole("main").getByRole("listitem").filter({ hasText: imported });
  await expect(card).toContainText("1 offene Meldung");
  await expect(card).toContainText("Werbung oder Spam");
  await card.getByRole("radio", { name: "Bleibt sichtbar" }).check();
  await card.getByLabel("Begründung").fill("Sachliche Meinung zum Artikel.");
  await card.getByRole("button", { name: "Entscheiden" }).click();
  await expect(card).toBeHidden();

  // Export im Judge.me-Format enthält die Bewertung
  const csv = await page.request.get("/bewertungen/export");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const text = await csv.text();
  expect(text.split("\n")[0]).toContain("title,body,rating,review_date");
  expect(text).toContain(imported);
});
