import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { E2E_PRODUCT as PRODUCT, SHOP } from "./constants";
import { withOwner } from "./db";
import { testPng } from "./helpers";

/*
 * Sprint Q10 – Videos in der Artikelgalerie und Abschnitt „Video“:
 * Im Admin einen YouTube-Link und ein eigenes MP4 an den Artikel hängen (falsche Datei und
 * falscher Link werden abgelehnt). Im Shop stehen beide in der Galerie: das MP4 vom eigenen
 * Server (mit Range), YouTube als Zwei-Klick mit Vorschaubild aus /media/_video. Bis zum Tipp geht
 * keine Anfrage an YouTube; danach lädt youtube-nocookie.com. Dazu der Abschnitt „Video“ unter
 * der Produktseite (Vorlage „product“).
 */

const STORAGE = path.resolve(import.meta.dirname, "..", process.env.STORAGE_DIR ?? "../../storage");
const GALLERY_ID = "bU2ldhPTTjY";
const SECTION_ID = "zNVJNhlYUfU";
// Kopf einer MP4-Datei (Box „ftyp“) – mehr prüft der Upload nicht
const MP4 = Buffer.concat([
  Buffer.from([0, 0, 0, 24]),
  Buffer.from("ftypisom"),
  Buffer.alloc(2048, 1),
]);

test("Video in der Galerie und als Abschnitt", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mobil", "Einmal reicht – Galerie und Shop am Handy");
  // Vorschaubilder liegen schon im Speicher: Der Shop-Server fragt YouTube im Test nie
  for (const id of [GALLERY_ID, SECTION_ID]) {
    mkdirSync(path.join(STORAGE, "_video", "youtube"), { recursive: true });
    writeFileSync(path.join(STORAGE, "_video", "youtube", id), testPng(96));
  }
  const [product] = await withOwner(
    (sql) => sql<{ id: string; theme: unknown }[]>`
      select p.id, s.theme_settings as theme from products p
      join shops s on s.tenant_id = p.tenant_id
      join tenants t on t.id = p.tenant_id
      where t.slug = 'demo' and p.slug = ${PRODUCT.slug}`,
  );
  if (!product) throw new Error("Testartikel fehlt – global-setup");
  const cleanup = async () => {
    const files = await withOwner(
      (sql) => sql<{ path: string | null }[]>`
        delete from product_videos where product_id = ${product.id} returning path`,
    );
    for (const { path: file } of files) if (file) rmSync(path.join(STORAGE, file), { force: true });
  };
  await cleanup();

  // Fremde Hosts zählen statt laden
  const foreign: string[] = [];
  await context.route(/^https?:\/\/(?!localhost[:/])/, async (route) => {
    foreign.push(route.request().url());
    await route.fulfill({ status: 200, contentType: "text/html", body: "<p>Video</p>" });
  });

  try {
    await page.goto(`/artikel/${product.id}`);
    const link = page.getByLabel("YouTube- oder Vimeo-Link");
    await link.fill("https://example.com/watch?v=abc");
    await page.getByRole("button", { name: "Video verlinken" }).click();
    await expect(
      page.getByText("Das ist kein Link zu einem YouTube- oder Vimeo-Video."),
    ).toBeVisible();
    await link.fill(`https://youtu.be/${GALLERY_ID}?si=teilen`);
    await page.getByRole("button", { name: "Video verlinken" }).click();
    await expect(page.locator('[data-galerie="video"]')).toHaveCount(1);
    await expect(page.locator('[data-galerie="video"]').getByText("YouTube")).toBeVisible();

    // Eigene Datei: ein Bild mit Video-Endung wird abgelehnt, ein echtes MP4 genommen
    const upload = page.locator("[data-video-upload] input");
    await upload.setInputFiles({
      name: "kein-video.mp4",
      mimeType: "video/mp4",
      buffer: testPng(),
    });
    await expect(page.getByText("Bitte ein Video im Format MP4 oder WebM wählen.")).toBeVisible();
    await upload.setInputFiles({ name: "montage.mp4", mimeType: "video/mp4", buffer: MP4 });
    await expect(page.locator('[data-galerie="video"]')).toHaveCount(2);
    const description = page.getByLabel("Beschreibung des Videos").last();
    await description.fill("So wird es montiert");
    await description.blur();
    await expect
      .poll(() =>
        withOwner(
          (sql) => sql`select title from product_videos where product_id = ${product.id}
            and kind = 'file'`,
        ).then((rows) => rows[0]?.title),
      )
      .toBe("So wird es montiert");

    // Abschnitt „Video“ unter jeder Produktseite
    await withOwner(
      (sql) => sql`
        update shops set theme_settings = jsonb_set(theme_settings, '{templates,product}',
          ${JSON.stringify([
            {
              id: "video-e2e",
              type: "video",
              visible: true,
              settings: {
                video: `https://www.youtube.com/watch?v=${SECTION_ID}`,
                title: "So einfach geht der Aufbau",
                layout: "neben",
              },
              blocks: [],
            },
          ])}::jsonb, true)
        where tenant_id = (select tenant_id from products where id = ${product.id})`,
    );

    // Shop: zwei Videos in der Galerie, nichts von YouTube vor dem Tipp
    await page.goto(`${SHOP}/produkt/${PRODUCT.slug}`);
    const slides = page.locator("[data-galerie-video]");
    await expect(slides).toHaveCount(2);
    const file = slides.locator("video");
    await expect(file).toHaveAttribute("aria-label", "So wird es montiert");
    const src = await file.getAttribute("src");
    expect(src).toMatch(/^\/media\/tenants\/.+\.mp4#t=0\.1$/);
    const part = await page.request.get(src!.replace(/#.*/, ""), {
      headers: { range: "bytes=4-11" },
    });
    expect(part.status()).toBe(206);
    expect(Buffer.from(await part.body()).toString("latin1")).toBe("ftypisom");

    const youtube = slides.locator("[data-video-vorschau]");
    await expect(youtube.locator("img")).toHaveAttribute(
      "src",
      `/media/_video/youtube/${GALLERY_ID}`,
    );
    const section = page.locator('[data-wws="video"]');
    await expect(
      section.getByRole("heading", { name: "So einfach geht der Aufbau" }),
    ).toBeVisible();
    await expect(section.locator("img")).toHaveAttribute(
      "src",
      `/media/_video/youtube/${SECTION_ID}`,
    );
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(foreign.filter((u) => /youtube|ytimg|google/.test(u))).toEqual([]);

    // Tipp auf Abspielen: erst jetzt lädt das Video – ohne Cookies und gleich abspielend
    await section.getByRole("button", { name: /Video abspielen/ }).click();
    await expect(section.locator("iframe")).toHaveAttribute(
      "src",
      `https://www.youtube-nocookie.com/embed/${SECTION_ID}?autoplay=1`,
    );
    await expect.poll(() => foreign.some((u) => u.includes("youtube-nocookie.com"))).toBe(true);
  } finally {
    await withOwner(
      (sql) => sql`update shops set theme_settings = ${JSON.stringify(product.theme)}::jsonb
        where tenant_id = (select tenant_id from products where id = ${product.id})`,
    );
    await cleanup();
  }
});
