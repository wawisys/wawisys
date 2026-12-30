import { expect, test } from "@playwright/test";
import { E2E_PURCHASE, E2E_SUPPLIER, MAILPIT } from "./constants";
import { acceptNextDialog, blockForeignHosts, pdfText, waitForMail } from "./helpers";

/*
 * Abnahme Phase K „Einkauf“: Lieferant anlegen und den Testkaffee (2 Stück) mit EK und
 * Mindestmenge 6 zuordnen, Mindestbestand 5 → Bestellvorschlag 8 (bis 2 × 5). Daraus wird ein
 * Entwurf; wawisys schickt ihn als PDF an den Lieferanten (damit bestellt), und zwei
 * Wareneingänge (5, dann 3) bringen den Bestand auf 10. Danach: Lagerwert 10 × 4,50 €.
 */

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Lieferant, Bestellvorschlag, Bestellung und Wareneingang", async ({ page }, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Ein Lauf genügt – Bestand und Lieferant sind geteilt",
  );
  const article = `${E2E_PURCHASE.title} · ${E2E_PURCHASE.sku}`;

  // Lieferant anlegen
  await page.goto("/einkauf/lieferanten/neu");
  await page.getByLabel("Name").fill(E2E_SUPPLIER);
  await page.getByLabel("E-Mail für Bestellungen").fill("e2e-lieferant@wawisys.test");
  await page.getByLabel("Deine Kundennummer dort").fill("K-4711");
  await page.getByLabel("Lieferzeit in Tagen").fill("5");
  await page.getByLabel("Straße und Hausnummer").fill("Bohnenweg 3");
  await page.getByLabel("PLZ", { exact: true }).fill("28195");
  await page.getByLabel("Ort", { exact: true }).fill("Bremen");
  await page.getByRole("button", { name: "Lieferant anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: E2E_SUPPLIER })).toBeVisible();

  // Artikel mit EK und Mindestmenge zuordnen
  await page.getByText("Artikel zuordnen").click();
  await page.getByLabel("Artikel", { exact: true }).selectOption({ label: article });
  await page.getByLabel("Artikelnr. beim Lieferanten").fill("RN-500");
  await page.getByLabel("EK netto (€)").fill("4,50");
  await page.getByLabel("Mindestmenge").fill("6");
  await page.getByLabel("Haltbarkeit bei Lieferung (Tage)").fill("30");
  await page.getByRole("button", { name: "Zuordnen" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();
  await expect(page.getByText(/haltbar 30 Tage/)).toBeVisible();
  await expect(page.getByText("Hauptlieferant", { exact: true })).toBeVisible();

  // Im Lager: Mindestbestand 5, die Einkauf-Karte zeigt den Lieferanten
  await page.getByRole("link", { name: E2E_PURCHASE.title }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lagerjournal" })).toBeVisible();
  const variantUrl = page.url();
  await expect(page.getByRole("heading", { name: "Einkauf" })).toBeVisible();
  await expect(page.getByText(/EK 4,50\s*€ netto/)).toBeVisible();
  await page.getByLabel("Mindestbestand").fill("5");
  await page.getByLabel("Mindestbestand").blur();
  await expect(page.getByText("Gespeichert.")).toBeVisible();

  // Bestellvorschlag: 8 Stück (2 × 5 − 2), daraus ein Entwurf
  await page.goto("/einkauf/vorschlag");
  const group = page.locator("div").filter({
    has: page.getByRole("heading", { name: E2E_SUPPLIER }),
  });
  const quantity = group.last().getByLabel(`Menge ${E2E_PURCHASE.title}`);
  await expect(quantity).toHaveValue("8");
  // Rechnung nachvollziehbar (KI Automat Sprint 7)
  const steps = group.last().locator("[data-rechnung]");
  await steps.getByText("Rechnung").click();
  await expect(steps.getByText("Auffüllen bis 10 → 8 Stück")).toBeVisible();
  await group.last().getByRole("button", { name: "Bestellung anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^EK-\d+$/ })).toBeVisible();
  const status = page.locator("main header");
  await expect(status.getByText("Entwurf", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Aus eigenem Postfach bestellen" })).toHaveAttribute(
    "href",
    /^mailto:e2e-lieferant@wawisys\.test\?subject=Bestellung%20EK-\d+&body=.*8%20%C3%97%20RN-500/,
  );

  const number = (await page.getByRole("heading", { level: 1 }).textContent())!.trim();

  // PDF: Lieferant mit Anschrift, Artikelnummer dort, EK und Summe
  const pdfLink = page.getByRole("link", { name: "PDF öffnen" });
  const pdf = await page.request.get((await pdfLink.getAttribute("href"))!);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  const pdfContent = await pdfText(new Uint8Array(await pdf.body()));
  for (const part of [number, E2E_SUPPLIER, "28195 Bremen", "K-4711", "RN-500", "4,50", "36,00"])
    expect(pdfContent).toContain(part);

  // An den Lieferanten senden: Mail mit PDF, Kopie an die Firma; danach „Bestellt“
  acceptNextDialog(page);
  await page.getByRole("button", { name: "An Lieferanten senden" }).click();
  await expect(page.getByText(/Bestellung an e2e-lieferant@wawisys\.test geschickt/)).toBeVisible();
  await expect(status.getByText("Bestellt", { exact: true })).toBeVisible();
  await expect(page.getByText(/Gesendet .* an e2e-lieferant@wawisys\.test/)).toBeVisible();
  const mail = await waitForMail("e2e-lieferant@wawisys.test", new RegExp(`Bestellung ${number}`));
  expect(mail.text).toContain("8 × RN-500");
  expect(mail.text).toContain("Kundennummer K-4711");
  const search = (await (
    await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"Bestellung ${number}"`)}&limit=1`,
    )
  ).json()) as { messages: { ID: string }[] };
  const message = (await (
    await fetch(`${MAILPIT}/api/v1/message/${search.messages[0]!.ID}`)
  ).json()) as {
    Attachments: { FileName: string; ContentType: string }[];
    Cc: { Address: string }[];
    ReplyTo: { Address: string }[];
  };
  expect(message.Attachments).toEqual([
    expect.objectContaining({
      FileName: `Bestellung-${number}.pdf`,
      ContentType: "application/pdf",
    }),
  ]);
  expect(message.Cc.length).toBe(message.ReplyTo.length);

  // Zwei Wareneingänge
  const received = page.getByRole("textbox", { name: new RegExp(E2E_PURCHASE.title) });
  await expect(received).toHaveValue("8");
  // Der erste Eingang per Scanner: „Mit Scanner zählen“ setzt auf 0, jeder Scan zählt eins hoch
  await page.getByRole("button", { name: "Mit Scanner zählen" }).click();
  await expect(received).toHaveValue("0");
  const code = page.getByLabel("Code scannen");
  await code.fill("NICHT-BESTELLT");
  await code.press("Enter");
  await expect(page.locator("[data-scan-feedback]")).toContainText(
    "Nicht in dieser Bestellung: NICHT-BESTELLT",
  );
  for (let i = 1; i <= 5; i++) {
    await code.fill(E2E_PURCHASE.sku);
    await code.press("Enter");
    await expect(page.locator("[data-scan-feedback]")).toContainText(`${i} von 8`);
  }
  await expect(received).toHaveValue("5");
  await page.getByRole("button", { name: "Wareneingang buchen" }).click();
  await expect(page.getByText("5 Stück eingebucht. Der Rest ist noch offen.")).toBeVisible();
  await expect(status.getByText("Teilweise geliefert", { exact: true })).toBeVisible();
  await expect(received).toHaveValue("3");
  await page.getByRole("button", { name: "Wareneingang buchen" }).click();
  await expect(page.getByText(/vollständig geliefert/)).toBeVisible();
  await expect(status.getByText("Erledigt", { exact: true })).toBeVisible();

  // Lagerjournal: 2 + 5 + 3 = 10, gebucht als Wareneingang zur Bestellung
  await page.goto(variantUrl);
  await expect(page.getByText(/Wareneingang EK-\d+/)).toHaveCount(2);
  await expect(page.getByText("+3", { exact: true })).toBeVisible();
  await expect(page.locator("main span.text-3xl")).toHaveText("10");

  // Lagerwert heute: 10 × 4,50 € = 45,00 €, auch als CSV
  await page.goto("/einkauf/lagerwert");
  await expect(page.getByRole("heading", { level: 1, name: "Lagerwert" })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: E2E_PURCHASE.sku });
  await expect(row).toContainText("10");
  await expect(row).toContainText(/45,00\s€/);
  const csv = await page.request.get(
    (await page.getByRole("link", { name: "CSV herunterladen" }).getAttribute("href"))!,
  );
  expect(await csv.text()).toContain(`${E2E_PURCHASE.sku};${E2E_PURCHASE.title};10;4,50;45,00`);
  const future = await page.request.get("/einkauf/lagerwert/export?tag=2999-01-01&format=csv");
  expect(future.status()).toBe(400);
});

test("Auswertung mit Rohertrag", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Lauf genügt");
  await page.goto("/bestellungen");
  await page.getByRole("link", { name: "Auswertung" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Auswertung" })).toBeVisible();
  for (const label of ["Umsatz netto", "Wareneinsatz", "Rohertrag", "Marge"])
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: "7 Tage" }).click();
  await expect(page.getByRole("link", { name: "7 Tage" })).toHaveAttribute("aria-current", "page");
  await page.getByLabel("Von").fill("2026-03-01");
  await page.getByLabel("Bis").fill("2026-02-01");
  await page.getByRole("button", { name: "Anzeigen" }).click();
  await expect(page.getByText("Der Zeitraum endet vor seinem Beginn.")).toBeVisible();
  // Kachel auf dem Dashboard führt hierher
  await page.goto("/");
  await page.getByRole("link", { name: /Rohertrag 30 Tage/ }).click();
  await expect(page).toHaveURL(/\/bestellungen\/auswertung$/);
});

test("Bestellvorschlag: Reichweite und Saison einstellen (K3, K7)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Lauf genügt – die Einstellung ist geteilt");
  await page.goto("/einkauf/vorschlag");
  await expect(page.getByText(/Die Menge reicht danach noch 4 Wochen/)).toBeVisible();
  await page.getByLabel("Reichweite nach dem Eintreffen").selectOption({ label: "8 Wochen" });
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Einstellungen gespeichert.")).toBeVisible();
  await expect(page.getByText(/Die Menge reicht danach noch 8 Wochen/)).toBeVisible();
  // Saison (K7): Schalter ist an, aus und wieder an
  const seasonal = page.getByLabel("Saison aus dem Vorjahr berücksichtigen");
  await expect(seasonal).toBeChecked();
  await expect(page.getByText(/Mit „Saison aus dem Vorjahr“/)).toBeVisible();
  await seasonal.uncheck();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/Mit „Saison aus dem Vorjahr“/)).toBeHidden();
  await expect(seasonal).not.toBeChecked();
  await seasonal.check();
  // Zurück auf den Standard, damit der nächste Lauf gleich anfängt
  await page.getByLabel("Reichweite nach dem Eintreffen").selectOption({ label: "4 Wochen" });
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/Die Menge reicht danach noch 4 Wochen/)).toBeVisible();
});
