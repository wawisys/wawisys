import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/*
 * Cookie-Banner im Browser (Sprint K4): ohne Einwilligung keine Anfrage an Tracking-Hosts, nach
 * der Auswahl genau die gewählten Dienste, Widerruf löscht deren Cookies, E-Commerce-Ereignisse
 * nur mit Einwilligung, Barrierefreiheit. Alle fremden Hosts beantwortet der Test selbst.
 */

const SHOP = "/s/demo";
const TRACKING =
  /stats\.example\.de|googletagmanager\.com|google-analytics\.com|facebook\.(net|com)/;

/** Fremde Anfragen mitschreiben und mit Attrappen beantworten */
async function intercept(context: BrowserContext): Promise<string[]> {
  const seen: string[] = [];
  await context.route(/^https?:\/\/(?!localhost)/, async (route) => {
    const url = route.request().url();
    seen.push(url);
    // Matomo-Attrappe setzt ein Besucher-Cookie wie das echte Skript
    if (url.includes("stats.example.de") && url.endsWith("matomo.js"))
      return route.fulfill({
        contentType: "application/javascript",
        body: "document.cookie='_pk_id.7.e2e=abc; path=/';document.cookie='_pk_ses.7.e2e=1; path=/';",
      });
    if (/\.js(\?|$)/.test(url))
      return route.fulfill({ contentType: "application/javascript", body: "" });
    return route.fulfill({ status: 204, body: "" });
  });
  return seen;
}

const tracking = (seen: string[]) => seen.filter((u) => TRACKING.test(u));

const banner = (page: Page) => page.getByRole("region", { name: "Cookie-Einstellungen" });
const center = (page: Page) => page.getByRole("dialog", { name: "Datenschutz-Präferenz-Center" });

async function chooseStatistics(page: Page) {
  await center(page).getByRole("tab", { name: "Analyse-Cookies" }).click();
  await center(page).getByRole("switch").click();
  await center(page).getByRole("button", { name: "Meine Auswahl bestätigen" }).click();
}

test.beforeEach(async ({ context }) => {
  await context.clearCookies();
});

test("ohne Einwilligung keine Anfrage an Tracking-Hosts – auch nach „Optionale deaktivieren“", async ({
  page,
  context,
}) => {
  const seen = await intercept(context);
  await page.goto(`${SHOP}/`);
  await expect(banner(page)).toBeVisible();
  await page.waitForTimeout(1000);
  expect(tracking(seen)).toEqual([]);

  await banner(page).getByRole("button", { name: "Optionale Cookies deaktivieren" }).click();
  await page.reload();
  await expect(banner(page)).toBeHidden();
  await page.waitForTimeout(1000);
  expect(tracking(seen)).toEqual([]);
  const consent = (await context.cookies()).find((c) => c.name === "wws_consent");
  expect(JSON.parse(decodeURIComponent(consent!.value)).c).toMatchObject({
    statistics: false,
    marketing: false,
  });
});

test("Statistik gewählt: genau Matomo und Google laden, Meta nicht; Warenkorb geht an Matomo", async ({
  page,
  context,
}) => {
  const seen = await intercept(context);
  await page.goto(`${SHOP}/`);
  await banner(page).getByRole("button", { name: "Cookie-Einstellungen" }).click();
  await chooseStatistics(page);
  await expect.poll(() => tracking(seen).some((u) => u.endsWith("matomo.js"))).toBe(true);
  await expect
    .poll(() => tracking(seen).some((u) => u.includes("googletagmanager.com/gtag/js")))
    .toBe(true);
  expect(tracking(seen).some((u) => /facebook/.test(u))).toBe(false);
  // Tag Manager gehört zu den Werbe-Cookies – mit Statistik allein lädt er nicht
  expect(tracking(seen).some((u) => u.includes("googletagmanager.com/gtm.js"))).toBe(false);

  // Artikel in den Warenkorb: Matomo bekommt das Ereignis
  await page.goto(`${SHOP}/produkt/leinenschal-dyne`);
  await page.getByRole("button", { name: "In den Warenkorb" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        ((window as unknown as { _paq?: unknown[][] })._paq ?? []).some(
          (entry) => entry[0] === "trackEcommerceCartUpdate",
        ),
      ),
    )
    .toBe(true);
});

/** Kauf wie die Bestellseite melden und die gtag-Aufrufe danach lesen */
async function purchaseCalls(page: Page): Promise<unknown[][]> {
  return page.evaluate(async () => {
    const w = window as unknown as { __wwsCommerce?: unknown[]; dataLayer?: unknown[] };
    (w.__wwsCommerce ??= []).push({
      name: "purchase",
      currency: "EUR",
      transactionId: "E2E-1",
      items: [{ id: "E2E-SKU", name: "E2E", price: 1990, quantity: 1 }],
    });
    window.dispatchEvent(new Event("wws:commerce"));
    await new Promise((r) => setTimeout(r, 300));
    return (w.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));
  });
}

test("Ads-Conversion nicht ohne Einwilligung in Werbe-Cookies", async ({ page, context }) => {
  await intercept(context);
  await page.goto(`${SHOP}/`);
  await banner(page).getByRole("button", { name: "Cookie-Einstellungen" }).click();
  await chooseStatistics(page);
  await expect
    .poll(() => page.evaluate(() => typeof (window as { gtag?: unknown }).gtag))
    .toBe("function");
  const statsOnly = await purchaseCalls(page);
  expect(statsOnly.some((c) => c[0] === "event" && c[1] === "purchase")).toBe(true);
  expect(statsOnly.some((c) => c[0] === "event" && c[1] === "conversion")).toBe(false);
  expect(statsOnly).toContainEqual(["config", "AW-123456789"]);
});

test("Tag Manager lädt mit „Alle zulassen“ und bekommt Ereignisse im dataLayer", async ({
  page,
  context,
}) => {
  const seen = await intercept(context);
  await page.goto(`${SHOP}/`);
  await banner(page).getByRole("button", { name: "Alle Cookies akzeptieren" }).click();
  await expect
    .poll(() => seen.some((u) => u.includes("googletagmanager.com/gtm.js?id=GTM-E2ETEST")))
    .toBe(true);
  await page.goto(`${SHOP}/produkt/leinenschal-dyne`);
  await page.getByRole("button", { name: "In den Warenkorb" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        ((window as unknown as { dataLayer?: { event?: string }[] }).dataLayer ?? []).some(
          (e) => e.event === "add_to_cart",
        ),
      ),
    )
    .toBe(true);
});

test("Ads-Conversion beim Kauf mit „Alle zulassen“", async ({ page, context }) => {
  await intercept(context);
  await page.goto(`${SHOP}/`);
  await banner(page).getByRole("button", { name: "Alle Cookies akzeptieren" }).click();
  await expect
    .poll(() => page.evaluate(() => typeof (window as { gtag?: unknown }).gtag))
    .toBe("function");
  const all = await purchaseCalls(page);
  expect(all).toContainEqual([
    "event",
    "conversion",
    { send_to: "AW-123456789/E2Ekauf", value: 19.9, currency: "EUR", transaction_id: "E2E-1" },
  ]);
});

test("Widerruf über den Link im Fuß löscht die Cookies des Dienstes", async ({ page, context }) => {
  await intercept(context);
  await page.goto(`${SHOP}/`);
  await banner(page).getByRole("button", { name: "Cookie-Einstellungen" }).click();
  await chooseStatistics(page);
  await expect
    .poll(async () => (await context.cookies()).some((c) => c.name.startsWith("_pk_id")))
    .toBe(true);

  await page.getByRole("contentinfo").getByText("Cookie-Einstellungen").click();
  await center(page).getByRole("tab", { name: "Analyse-Cookies" }).click();
  await center(page).getByRole("switch").click();
  await Promise.all([
    page.waitForEvent("load"),
    center(page).getByRole("button", { name: "Meine Auswahl bestätigen" }).click(),
  ]);
  await expect
    .poll(async () => (await context.cookies()).filter((c) => c.name.startsWith("_pk_")).length)
    .toBe(0);
});

test("Banner und Präferenz-Center ohne schwere Barrieren (axe)", async ({ page, context }) => {
  await intercept(context);
  await page.goto(`${SHOP}/`);
  await expect(banner(page)).toBeVisible();
  const serious = (r: Awaited<ReturnType<AxeBuilder["analyze"]>>) =>
    r.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(serious(await new AxeBuilder({ page }).include(".wwsc-banner").analyze())).toEqual([]);

  await banner(page).getByRole("button", { name: "Cookie-Einstellungen" }).click();
  await expect(center(page)).toBeVisible();
  expect(serious(await new AxeBuilder({ page }).include(".wwsc-modal").analyze())).toEqual([]);

  // ESC schließt das Center, der Banner bleibt (noch keine Entscheidung)
  await page.keyboard.press("Escape");
  await expect(center(page)).toBeHidden();
  await expect(banner(page)).toBeVisible();
});

test("Screenshots für den Abgleich mit Studio Luy", async ({ page, context }, info) => {
  test.skip(!process.env.SHOTS, "nur mit SHOTS=1");
  await intercept(context);
  await page.goto(`${SHOP}/`);
  await expect(banner(page)).toBeVisible();
  const dir = "../../docs/consent/reference";
  await page.screenshot({ path: `${dir}/wawisys-${info.project.name}-layer1.png` });
  await banner(page).getByRole("button", { name: "Cookie-Einstellungen" }).click();
  await expect(center(page)).toBeVisible();
  await page.screenshot({ path: `${dir}/wawisys-${info.project.name}-settings.png` });
});
