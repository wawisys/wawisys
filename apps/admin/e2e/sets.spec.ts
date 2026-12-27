import { expect, test } from "@playwright/test";
import { E2E_SET, E2E_SET_PARTS, E2E_SET_SIZES, SHOP } from "./constants";
import { addTestProductToCart, blockForeignHosts, buyer, checkout, unique } from "./helpers";

/*
 * Abnahme Phase J „Sets“: Im Admin wird „E2E Grillset“ zum Set aus 1 × Zange und 2 × Gewürz
 * (5 bzw. 7 Stück → 3 Sets lieferbar). Im Shop steht der Inhalt auf der Produktseite; nach dem
 * Kauf von einem Set liegen noch 4 Zangen und 5 Gewürze da. Die Artikel legt global-setup.ts an.
 */

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Set anlegen, im Shop kaufen – vom Lager gehen die Inhalte", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Lauf genügt – der Bestand ist geteilt");
  const [zange, gewuerz] = E2E_SET_PARTS;

  // Admin: Artikel zum Set machen
  await page.goto(`/artikel?q=${encodeURIComponent(E2E_SET.title)}`);
  await page.getByRole("link", { name: E2E_SET.title }).filter({ visible: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: E2E_SET.title })).toBeVisible();
  await page.getByRole("checkbox", { name: /Dieser Artikel ist ein Set/ }).check();
  await page.getByLabel("Inhalt 1").selectOption({ label: `${zange.title} · ${zange.sku}` });
  await page.getByLabel("Inhalt 2").selectOption({ label: `${gewuerz.title} · ${gewuerz.sku}` });
  await page.getByLabel("Menge 2").fill("2");
  await page.getByRole("button", { name: "Set speichern" }).click();
  await expect(page.getByText("Set gespeichert.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Set-Inhalt" })).toBeVisible();
  await expect(page.getByText(/lieferbar:\s*3/)).toBeVisible();
  await expect(page.getByText(`2 × ${gewuerz.title}`)).toBeVisible();

  // Shop: Inhalt auf der Produktseite, ein Set kaufen
  await page.goto(`${SHOP}/produkt/${E2E_SET.slug}`);
  await expect(page.getByText("Im Set enthalten:")).toBeVisible();
  await expect(page.getByText(`2 × ${gewuerz.title}`)).toBeVisible();
  const cart = await addTestProductToCart(page, E2E_SET.slug);
  await expect(cart.getByText(`1 × ${zange.title}, 2 × ${gewuerz.title}`)).toBeVisible();
  await checkout(page, buyer(unique(info)));

  // Admin: Inhalte sind abgebucht, das Set selbst hat keinen Bestand
  await page.goto(`/artikel?q=${encodeURIComponent(E2E_SET.title)}`);
  await page.getByRole("link", { name: E2E_SET.title }).filter({ visible: true }).first().click();
  await expect(page.getByText("4 auf Lager")).toBeVisible();
  await expect(page.getByText("5 auf Lager")).toBeVisible();
  await expect(page.getByText(/lieferbar:\s*2/)).toBeVisible();

  // Die Zange lässt sich nicht löschen, solange sie im Set steckt
  await page.getByRole("link", { name: new RegExp(`1 × ${zange.title}`) }).click();
  await expect(page.getByRole("heading", { level: 1, name: zange.title })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Artikel löschen" }).click();
  await expect(page.getByText(/Löschen geht nicht: Der Artikel steckt in dem Set/)).toBeVisible();
});

/*
 * Sprint J3 „Sets mit Varianten“: Das Variantenset (S, XL) bekommt nur für S einen Inhalt. XL zeigt
 * im Admin „XL: noch kein Inhalt“ und ist im Shop nicht bestellbar. „Inhalt von S übernehmen“
 * füllt XL; danach sind beide lieferbar. Gekauft wird nichts – der Bestand bleibt wie oben.
 */
test("Set mit Varianten: eigener Inhalt je Größe, leere Größe nicht bestellbar", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Ein Lauf genügt – der Bestand ist geteilt");
  const [zange, gewuerz] = E2E_SET_PARTS;
  const s = `S · ${E2E_SET_SIZES.sku}-S`;
  const xl = `XL · ${E2E_SET_SIZES.sku}-XL`;

  await page.goto(`/artikel?q=${encodeURIComponent(E2E_SET_SIZES.title)}`);
  await page
    .getByRole("link", { name: E2E_SET_SIZES.title })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: E2E_SET_SIZES.title })).toBeVisible();
  await page.getByRole("checkbox", { name: /Dieser Artikel ist ein Set/ }).check();
  await page.getByLabel(`${s}: Inhalt 1`).selectOption({ label: `${zange.title} · ${zange.sku}` });
  await page
    .getByLabel(`${s}: Inhalt 2`)
    .selectOption({ label: `${gewuerz.title} · ${gewuerz.sku}` });
  await page.getByLabel(`${s}: Menge 2`).fill("2");
  await page.getByRole("button", { name: "Set speichern" }).click();
  await expect(page.getByText("Set gespeichert.")).toBeVisible();
  await expect(page.getByText(/XL: noch kein Inhalt/)).toBeVisible();

  // Shop: S zeigt den Inhalt, XL ist nicht bestellbar
  await page.goto(`${SHOP}/produkt/${E2E_SET_SIZES.slug}`);
  await expect(page.getByText("Im Set enthalten:")).toBeVisible();
  await expect(page.getByText(`2 × ${gewuerz.title}`)).toBeVisible();
  await page.getByRole("button", { name: "XL", exact: true }).click();
  await expect(page.getByText("Im Set enthalten:")).toBeHidden();
  await expect(page.getByText(/ausverkauft/)).toBeVisible();

  // Admin: Inhalt von S nach XL übernehmen
  await page.goto(`/artikel?q=${encodeURIComponent(E2E_SET_SIZES.title)}`);
  await page
    .getByRole("link", { name: E2E_SET_SIZES.title })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: `Inhalt von ${s} übernehmen` }).click();
  await expect(page.getByLabel(`${xl}: Menge 2`)).toHaveValue("2");
  await page.getByRole("button", { name: "Set speichern" }).click();
  await expect(page.getByText("Set gespeichert.")).toBeVisible();
  await expect(page.getByText(/XL: noch kein Inhalt/)).toBeHidden();
  await expect(page.getByText(/lieferbar:\s*0/)).toBeHidden();
});
