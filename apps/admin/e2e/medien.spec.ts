import { expect, test } from "@playwright/test";
import { withOwner } from "./db";
import { testPng, unique } from "./helpers";

/*
 * Medienbibliothek: eigener Menüpunkt, mehrere Bilder hochladen, Alt-Text speichern, suchen und
 * filtern; die alte Adresse unter „Shop gestalten“ leitet weiter.
 */
test("Medien: hochladen, Alt-Text, Suche und Filter", async ({ page }, info) => {
  const suffix = unique(info);
  const names = [`kopf-${suffix}`, `banner-${suffix}`];
  try {
    await page.goto("/einstellungen/shop/medien");
    await expect(page).toHaveURL(/\/medien$/);
    await expect(page.getByRole("heading", { name: "Medien", level: 1 })).toBeVisible();

    await page.locator("#medien-upload").setInputFiles(
      names.map((name, i) => ({
        name: `${name}.png`,
        mimeType: "image/png",
        buffer: testPng(64 + i * 16),
      })),
    );
    await expect(page.getByText("2 Bilder hochgeladen.")).toBeVisible();

    // Suche nach dem Namen findet genau das eine Bild
    await page.getByLabel("Bilder suchen").fill(names[0]!);
    await page.getByRole("button", { name: "Suchen" }).click();
    const card = page.locator("[data-medien-bild]").filter({ hasText: names[0]! });
    await expect(page.locator("[data-medien-bild]")).toHaveCount(1);
    await expect(card.getByText("Neu")).toBeVisible();
    await expect(card.getByText("64 × 64 px")).toBeVisible();

    // Alt-Text speichern – bleibt nach dem Neuladen und ist durchsuchbar
    await card.getByLabel("Alt-Text").fill("Akku für Mähroboter");
    await card.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Alt-Text gespeichert.")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`q=${names[0]}`));
    await page.getByLabel("Bilder suchen").fill("Akku für Mähroboter");
    await page.getByRole("button", { name: "Suchen" }).click();
    await expect(page.locator("[data-medien-bild]").filter({ hasText: names[0]! })).toHaveCount(1);
    await expect(
      page.locator("[data-medien-bild]").filter({ hasText: names[0]! }).getByLabel("Alt-Text"),
    ).toHaveValue("Akku für Mähroboter");

    // Filter: neue Bilder sind ungenutzt, unter „Artikel“ stehen sie nicht
    await page.goto(`/medien?filter=ungenutzt&q=${suffix}`);
    await expect(page.locator("[data-medien-bild]")).toHaveCount(2);
    await page.goto(`/medien?art=artikel&q=${suffix}`);
    await expect(page.locator("[data-medien-bild]")).toHaveCount(0);

    // Menüpunkt links – auf dem Handy unter „Einstellungen“
    if (info.project.name === "mobil") {
      await page.goto("/mehr");
      await page.getByRole("link", { name: "Medien (alle Bilder)" }).click();
    } else {
      await page.goto("/");
      await page.getByRole("link", { name: "Medien", exact: true }).click();
    }
    await expect(page).toHaveURL(/\/medien$/);
  } finally {
    await withOwner((sql) => sql`delete from media_assets where name in ${sql(names)}`);
  }
});
