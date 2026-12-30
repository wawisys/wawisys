import { expect, test } from "@playwright/test";
import { SHOP } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * SEO-Bereich (Q1): Übersicht mit Befunden, eigener Titel und eigene Beschreibung mit Vorschau –
 * der Shop zeigt den Titel. Handy und Rechner nehmen verschiedene Artikel; danach wieder leer.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("SEO: Übersicht, Titel und Beschreibung für einen Artikel", async ({ page, isMobile }) => {
  const [product] = await withOwner(
    (sql) => sql<{ id: string; slug: string; title: string }[]>`
      select p.id, p.slug, p.title from products p
      join shops s on s.tenant_id = p.tenant_id and s.slug = 'demo'
      where p.active and not p.members_only
      order by p.title offset ${isMobile ? 1 : 0} limit 1`,
  );
  const reset = () =>
    withOwner(
      (sql) =>
        sql`update products set seo_title = '', seo_description = '', seo_keyword = '' where id = ${product!.id}`,
    );
  await reset();
  try {
    await page.goto("/seo");
    await expect(page.getByRole("heading", { name: "SEO", exact: true })).toBeVisible();
    await expect(page.getByText("Seiten geprüft")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Befunde" })).toBeVisible();
    // Reiter: Seiten (Standard) mit Startseite, Artikel ohne Startseite
    const tabs = page.getByRole("navigation", { name: "Bereich wählen" });
    await expect(tabs.getByRole("link", { name: /^Seiten/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("heading", { name: "Startseite" })).toBeVisible();
    await tabs.getByRole("link", { name: /^Artikel/ }).click();
    await expect(page).toHaveURL(/bereich=artikel/);
    await expect(page.getByText("Artikel geprüft")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Startseite" })).toHaveCount(0);
    await page.getByText(/^Alle Artikel \(\d+\)$/).click();
    await expect(page.getByText(/^Seite 1 von \d+$/)).toBeVisible();

    await page.goto(`/seo/artikel/${product!.id}`);
    await expect(page.getByRole("heading", { name: product!.title })).toBeVisible();
    await expect(page.getByText("Vorschau in Google")).toBeVisible();
    const title = `${product!.title} online kaufen – E2E`;
    await page.getByLabel("SEO-Titel").fill(title);
    await page
      .getByLabel("Meta-Beschreibung")
      .fill(
        "Jetzt bestellen und schnell geliefert bekommen – mit allen Angaben zu Inhalt und Herkunft.",
      );
    // Vorschau und Längenanzeige folgen der Eingabe
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByText(/^\d+ Zeichen · ca\. \d+ von 580 px$/)).toBeVisible();
    // Hauptkeyword: live geprüft in Titel, Beschreibung, Überschrift, Adresse
    const checks = page.getByRole("list", { name: "Hauptkeyword-Prüfung" });
    await page.getByLabel("Hauptkeyword", { exact: true }).fill(product!.title);
    await expect(checks.getByText("Steht im Titel")).toBeVisible();
    await expect(checks.getByText("Steht in der Überschrift (H1)")).toBeVisible();
    await expect(checks.getByText("Fehlt in der Meta-Beschreibung")).toBeVisible();
    await page.getByLabel("Hauptkeyword", { exact: true }).fill("Zahnbürste Elefant");
    await expect(checks.getByText("Fehlt im Titel")).toBeVisible();
    await expect(checks.getByText("Fehlt in der Adresse")).toBeVisible();
    await page.getByLabel("Hauptkeyword", { exact: true }).fill(product!.title);
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Gespeichert – der Shop zeigt es ab sofort.")).toBeVisible();

    // Nach dem Speichern meldet die Seite, dass es in der Beschreibung fehlt
    await page.reload();
    await expect(page.getByLabel("Hauptkeyword", { exact: true })).toHaveValue(product!.title);
    await expect(page.getByText("Hauptkeyword nicht in der Meta-Beschreibung")).toBeVisible();

    await page.goto(`${SHOP}/produkt/${product!.slug}`);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      /^Jetzt bestellen/,
    );
  } finally {
    await reset();
  }
});

test("GEO: häufige Fragen für einen Artikel, im Shop sichtbar und als FAQPage", async ({
  page,
  isMobile,
}) => {
  const [product] = await withOwner(
    (sql) => sql<{ id: string; slug: string; title: string }[]>`
      select p.id, p.slug, p.title from products p
      join shops s on s.tenant_id = p.tenant_id and s.slug = 'demo'
      where p.active and not p.members_only
      order by p.title offset ${isMobile ? 3 : 2} limit 1`,
  );
  const reset = () =>
    withOwner((sql) => sql`update products set seo_faq = '[]'::jsonb where id = ${product!.id}`);
  await reset();
  try {
    await page.goto(`/seo/artikel/${product!.id}`);
    await expect(page.getByRole("heading", { name: "Häufige Fragen (GEO)" })).toBeVisible();
    await page.getByRole("button", { name: "Frage hinzufügen" }).click();
    await page.getByLabel("Frage 1", { exact: true }).fill("Wie schnell wird geliefert?");
    await page
      .getByLabel("Antwort 1", { exact: true })
      .fill("Bestellungen bis 14 Uhr verschicken wir am selben Werktag, Lieferzeit 1–3 Werktage.");
    await page.getByRole("button", { name: "Frage hinzufügen" }).click();
    await page.getByLabel("Frage 2", { exact: true }).fill("Leer?");
    await page.getByRole("button", { name: "Frage 2 entfernen" }).click();
    await expect(page.getByLabel("Frage 2", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Gespeichert – der Shop zeigt es ab sofort.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Frage 1", { exact: true })).toHaveValue(
      "Wie schnell wird geliefert?",
    );
    // Weniger als 3 Fragen: Hinweis der GEO-Prüfung
    await expect(page.getByText("Weniger als 3 Fragen")).toBeVisible();

    await page.goto(`${SHOP}/produkt/${product!.slug}`);
    const faq = page.locator('[data-wws="seo-faq"]');
    await expect(faq.getByRole("heading", { name: "Häufige Fragen" })).toBeVisible();
    await faq.getByText("Wie schnell wird geliefert?").click();
    await expect(faq.getByText(/am selben Werktag/)).toBeVisible();
    const data = await faq.locator('script[type="application/ld+json"]').textContent();
    expect(JSON.parse(data!)).toMatchObject({
      "@type": "FAQPage",
      mainEntity: [{ name: "Wie schnell wird geliefert?" }],
    });
  } finally {
    await reset();
  }
});

test("GEO: häufige Fragen direkt auf der Artikelseite", async ({ page, isMobile }) => {
  const [product] = await withOwner(
    (sql) => sql<{ id: string; slug: string }[]>`
      select p.id, p.slug from products p
      join shops s on s.tenant_id = p.tenant_id and s.slug = 'demo'
      where p.active and not p.members_only
      order by p.title offset ${isMobile ? 5 : 4} limit 1`,
  );
  const reset = () =>
    withOwner((sql) => sql`update products set seo_faq = '[]'::jsonb where id = ${product!.id}`);
  await reset();
  try {
    await page.goto(`/artikel/${product!.id}#fragen`);
    const title = page.getByLabel("Titel", { exact: true });
    const original = await title.inputValue();
    // Ungespeicherte Eingaben im Artikelformular überstehen das Speichern der Fragen
    await title.fill(`${original} (Entwurf)`);
    await page.getByRole("button", { name: "Frage hinzufügen" }).click();
    await page.getByLabel("Frage 1", { exact: true }).fill("Was ist im Lieferumfang?");
    await page.getByRole("button", { name: "Fragen speichern" }).click();
    await expect(page.getByText("Jede Frage braucht eine Antwort.")).toBeVisible();
    await page.getByLabel("Antwort 1", { exact: true }).fill("Ein Stück, wie abgebildet.");
    await page.getByRole("button", { name: "Fragen speichern" }).click();
    await expect(page.getByText(/^Gespeichert – der Shop zeigt die Fragen/)).toBeVisible();
    await expect(title).toHaveValue(`${original} (Entwurf)`);
    await page.reload();
    await expect(title).toHaveValue(original);
    await expect(page.getByLabel("Frage 1", { exact: true })).toHaveValue(
      "Was ist im Lieferumfang?",
    );

    await page.goto(`${SHOP}/produkt/${product!.slug}`);
    const faq = page.locator('[data-wws="seo-faq"]');
    await faq.getByText("Was ist im Lieferumfang?").click();
    await expect(faq.getByText("Ein Stück, wie abgebildet.")).toBeVisible();
  } finally {
    await reset();
  }
});

test("GEO: KI-Crawler-Schalter und llms.txt", async ({ page, isMobile }) => {
  test.skip(isMobile, "Schalter gilt für den ganzen Shop – einmal reicht");
  const reset = () =>
    withOwner(
      (sql) =>
        sql`update shops set ai_crawlers = true where tenant_id = (select tenant_id from shops where slug = 'demo')`,
    );
  await reset();
  try {
    await page.goto("/seo");
    const box = page.locator("[data-ai-crawlers]");
    await box.getByRole("button", { name: "KI-Crawler sperren" }).click();
    await expect(box.getByText("KI-Crawler sind jetzt im robots.txt gesperrt.")).toBeVisible();
    const [shop] = await withOwner(
      (sql) => sql<{ ai_crawlers: boolean; status: string }[]>`
        select ai_crawlers, status from shops where slug = 'demo'`,
    );
    expect(shop!.ai_crawlers).toBe(false);
    await expect(box.getByRole("button", { name: "KI-Crawler zulassen" })).toBeVisible();
    const robots = await (await page.request.get(`${SHOP}/robots.txt`)).text();
    // Vor der Eröffnung sperrt robots.txt ohnehin alles
    if (shop!.status === "live") expect(robots).toContain("User-agent: GPTBot\nDisallow: /");
    else expect(robots).toBe("User-agent: *\nDisallow: /\n");

    const llms = await page.request.get(`${SHOP}/llms.txt`);
    if (llms.status() === 200) expect(await llms.text()).toMatch(/^# .+\n/);
  } finally {
    await reset();
  }
});

test("Bestätigungs-Tags: Code oder ganzen Meta-Tag eintragen, der Shop zeigt ihn", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Gilt für den ganzen Shop – einmal reicht");
  const reset = () =>
    withOwner(
      (sql) =>
        sql`update shops set site_verification = '{}'::jsonb where tenant_id = (select tenant_id from shops where slug = 'demo')`,
    );
  await reset();
  try {
    await page.goto("/seo");
    const box = page.locator("[data-site-verification]");
    await box
      .getByLabel("Google Search Console")
      .fill('<meta name="google-site-verification" content="E2E_google-Code123" />');
    await box.getByLabel("Bing Webmaster Tools").fill("E2EBING0123456789");
    await box.getByRole("button", { name: "Speichern" }).click();
    await expect(box.getByText(/Gespeichert – die Tags stehen/)).toBeVisible();

    const html = await (await page.request.get(`${SHOP}/`)).text();
    expect(html).toContain('<meta name="google-site-verification" content="E2E_google-Code123"/>');
    expect(html).toContain('<meta name="msvalidate.01" content="E2EBING0123456789"/>');

    // Tag einer anderen Plattform im falschen Feld wird abgewiesen
    await box
      .getByLabel("Pinterest")
      .fill('<meta name="msvalidate.01" content="E2EBING0123456789" />');
    await box.getByRole("button", { name: "Speichern" }).click();
    await expect(box.getByText(/Pinterest: Bitte nur den Code/)).toBeVisible();
  } finally {
    await reset();
  }
});
