import { expect, test } from "@playwright/test";
import { blockForeignHosts } from "./helpers";

/*
 * Video in der Hilfe: Vorschaubild vom eigenen Server, bis zum Klick keine Anfrage an YouTube oder
 * Google; der Klick lädt den Player von youtube-nocookie.com mit Autoplay.
 */
test("Video „Online-Shop eröffnen“ startet erst nach Klick", async ({ page, context }) => {
  const foreign = await blockForeignHosts(context);
  await page.goto("/hilfe");
  // Sechs Videos: Shop eröffnen, Artikel, Shop-Design, Bestellung abwickeln, SEO, selbst hosten
  await expect(page.locator("[data-hilfe-video]")).toHaveCount(6);
  for (const poster of [
    "/videos/-1SPYZmnGjY.jpg",
    "/videos/lz6SO40V7nE.jpg",
    "/videos/bU2ldhPTTjY.jpg",
    "/videos/zNVJNhlYUfU.jpg",
    "/videos/NR1deqID7PY.jpg",
  ])
    await expect(page.locator(`[data-hilfe-video] img[src="${poster}"]`)).toBeVisible();
  const video = page.locator("[data-hilfe-video]").filter({ hasText: "Online-Shop eröffnen" });
  await expect(video.getByRole("heading", { name: /Online-Shop eröffnen/ })).toBeVisible();
  const play = video.getByRole("button", { name: /^Video abspielen: Online-Shop eröffnen/ });
  await expect(play).toBeVisible();
  const box = await play.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await expect(video.locator("img")).toHaveAttribute("src", "/videos/KDI_HOyyEu0.jpg");
  expect(foreign.filter((url) => /youtube|ytimg|google/.test(url))).toEqual([]);

  await play.click();
  const frame = video.locator("iframe");
  await expect(frame).toHaveAttribute(
    "src",
    "https://www.youtube-nocookie.com/embed/KDI_HOyyEu0?autoplay=1&rel=0&modestbranding=1",
  );
  await expect
    .poll(() => foreign.some((url) => url.startsWith("https://www.youtube-nocookie.com/embed/")))
    .toBe(true);
});
