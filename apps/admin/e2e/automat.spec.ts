import { expect, test } from "@playwright/test";
import { addDays, berlinToday, evaluateShopCheck } from "@wawisys/db";
import {
  E2E_AUTOMAT_BATCHES,
  E2E_AUTOMAT_PRODUCT as PRODUCT,
  E2E_MAIL_ALLOWLIST,
  E2E_MAIL_SERVER as MAIL,
  SHOP,
} from "./constants";
import { withOwner } from "./db";
import { acceptNextDialog, blockForeignHosts, testPng, waitForMail } from "./helpers";

/*
 * Abnahme KI Automat Sprint 3: Testlauf → Vorschlag (feste Regeln, Standardtext ohne Gateway) →
 * Freigabe → Protokoll; „Alles anhalten“ stoppt; nur Inhaber ändern Modus, die Änderung steht im
 * Protokoll. Lokal ist kein KI-Gateway eingerichtet – genau der Fall „bei abgeschalteter KI“.
 * Sprint 4: Banner-Reiter mit drei Bildern; nach der Freigabe zeigt die Startseite das
 * Angebotsbanner statt des ersten Banners, nach „Alles anhalten“ ist es wieder weg.
 * Sprint 5: eigener Mailserver (Mailpit) eintragen und prüfen – Anmeldung und Testmail echt, DNS
 * lokal nicht (Test-Domain), daher setzt der Test „geprüft“ direkt; Angebotsmail mit Vorschau,
 * Testmail an mich, Senden an Test-Abonnenten mit Abmeldelink und Preis von heute.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("KI Automat im Menü (Handy: über Einstellungen)", async ({ page, isMobile }) => {
  if (isMobile) {
    await page.goto("/mehr");
    await page.getByRole("link", { name: "KI Automat" }).click();
  } else {
    await page.goto("/");
    await page.getByRole("link", { name: "KI Automat" }).first().click();
  }
  await expect(page.locator("[data-status-leiste]")).toBeVisible();
});

test("Testlauf, Freigabe, Anhalten, Einstellungen, Protokoll", async ({ page }, info) => {
  // Ein Lauf je Woche und Shop – zwei Projekte gleichzeitig kämen sich in die Quere
  test.skip(info.project.name !== "desktop", "Ein Lauf je Woche – einmal reicht");
  await page.goto("/automat");
  // Status-Leiste (Sprint M18): Zustand, ein passender Knopf, „Alles anhalten“ nur wenn etwas läuft
  await expect(page.getByText("Automat aus", { exact: true })).toBeVisible();
  await expect(page.locator("[data-zustand]")).toHaveText(/^Diese Woche kein Angebot/);
  await expect(page.getByRole("link", { name: "Angebot selbst anlegen" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Alles anhalten" })).toHaveCount(0);
  // Ohne laufendes Angebot kein Angebotsbanner im Shop
  await page.goto(`${SHOP}/`);
  await expect(page.locator("[data-angebotsbanner]")).toHaveCount(0);

  // Zeitplan so, dass die Live-Zeit dieser Woche schon vorbei ist: Freigabe → sofort live.
  // Ungültig zuerst – die Eingaben bleiben nach dem Fehler stehen
  await page.goto("/automat/einstellungen");
  await page.getByLabel("Vorbereiten: Tag").selectOption({ label: "Montag" });
  await page.getByLabel("Vorbereiten: Uhrzeit").selectOption({ label: "0 Uhr" });
  await page.getByLabel("Live gehen: Tag").selectOption({ label: "Montag" });
  await page.getByLabel("Live gehen: Uhrzeit").selectOption({ label: "0 Uhr" });
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/nach dem Vorbereiten liegen/)).toBeVisible();
  await page.getByLabel("Live gehen: Uhrzeit").selectOption({ label: "1 Uhr" });
  // Angebotsmail: Zeit wählen, automatisch aus – im Test sendet der Händler selbst (Sprint 5)
  await page.getByLabel("Angebotsmail: Tag").selectOption({ label: "Montag" });
  await page.getByLabel("Angebotsmail: Uhrzeit").selectOption({ label: "2 Uhr" });
  await page.getByLabel(/Automatisch senden/).uncheck();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();
  await page.locator('nav[aria-label="KI Automat"] a[href="/automat"]').click();

  // Testlauf: die teure Charge gewinnt; ohne Gateway der Standardtext. Die Übersicht zeigt den
  // Vorschlag unter „Geplant“ (Sprint M16), ein Klick öffnet den Lauf
  await page.getByText("So arbeitet der Automat").click();
  await page.getByRole("button", { name: "Testlauf jetzt" }).click();
  const tile = page
    .locator('[data-spalte="geplant"] [data-lauf]')
    .filter({ hasText: PRODUCT.title });
  await expect(tile.getByText("Wartet auf Freigabe")).toBeVisible();
  await expect(tile.getByText(/799,20\s€ statt 999,00\s€/)).toBeVisible();
  await expect(page.locator("[data-zustand]")).toHaveText("Ein Angebot wartet auf deine Freigabe.");
  await expect(page.getByRole("link", { name: "Ansehen und freigeben" })).toBeVisible();
  // Kein zweiter Testlauf in derselben Woche
  await expect(page.getByRole("button", { name: "Testlauf jetzt" })).toHaveCount(0);
  await expect(tile.locator("[data-banner-link]")).toHaveText("Banner hochladen");
  await tile.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/automat\/lauf\/[0-9a-f-]{36}$/);
  const runUrl = page.url();
  const run = page.locator("section, div").filter({
    has: page.getByRole("heading", { name: /^MHD-Angebot · Lauf/ }),
  });
  await expect(run.getByText("Wartet auf Freigabe").first()).toBeVisible();
  await expect(run.getByText(new RegExp(`^${PRODUCT.title}:`)).first()).toBeVisible();
  await expect(run.getByText(/799,20\s€ statt 999,00\s€/).first()).toBeVisible();
  await expect(run.getByText(/^20 % günstiger, weil das MHD am/).first()).toBeVisible();
  await expect(run.getByText(`Diese Woche günstiger: ${PRODUCT.title}`).first()).toBeVisible();
  await expect(run.getByText(/Fester Standardtext – KI nicht eingerichtet/).first()).toBeVisible();
  // Termin von Hand (Sprint M16): Ende vor dem Start geht nicht, ein kürzeres Angebot schon
  const termin = page.locator("[data-termin]");
  await termin.getByLabel("Live ab").fill(addDays(berlinToday(), 5));
  await termin.getByLabel(/^Endet am/).fill(addDays(berlinToday(), 2));
  await termin.getByRole("button", { name: "Termin speichern" }).click();
  await expect(termin.getByText("Das Ende liegt vor dem Start.")).toBeVisible();
  const until = addDays(berlinToday(), 3);
  await termin.getByLabel("Live ab").fill(berlinToday());
  await termin.getByLabel(/^Endet am/).fill(until);
  await termin.getByRole("button", { name: "Termin speichern" }).click();
  await expect(termin.getByText("Termin gespeichert.")).toBeVisible();
  const [y, m, d] = until.split("-");
  const untilText = `${d}.${m}.${y}`;
  await expect(
    run.getByText(new RegExp(`Angebot bis ${untilText.replace(/\./g, "\\.")}`)).first(),
  ).toBeVisible();

  // Banner-Reiter: drei Bilder, noch nicht live; Vorlage wechseln rendert neu
  await page.locator('nav[aria-label="KI Automat"] a[href="/automat/banner"]').click();
  await expect(page.getByText("Noch nicht live")).toBeVisible();
  for (const label of ["Startseite", "Handy hochkant", "Mail und Social"])
    await expect(
      page.getByRole("img", { name: new RegExp(`^${label}: ${PRODUCT.title}`) }),
    ).toBeVisible();
  await page.getByRole("radio", { name: /Foto als Hintergrund/ }).check();
  await page.getByRole("button", { name: "Vorlage speichern" }).click();
  await expect(page.getByText(/Vorlage „Foto als Hintergrund“/)).toBeVisible();

  await page.goto(runUrl);
  // Vorschau mit Auswahlgrund in Zahlen, Empfängerzahl, „Andere Charge“ und „Aussetzen“
  await expect(run.locator("[data-auswahlgrund]").first()).toContainText(
    /blieben voraussichtlich \d+ von \d+ Stück liegen/,
  );
  await expect(run.getByText(/Angebotsmail von Hand an \d+ Abonnent/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Andere Charge" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Diese Woche aussetzen" })).toBeVisible();
  await page.getByRole("button", { name: "Freigeben" }).click();
  // Live-Zeit dieser Woche ist vorbei: gleich live
  await expect(run.getByText("Live", { exact: true }).first()).toBeVisible();
  // Nach dem Livegang prüft der Worker die Shopseite; bis dahin „läuft“
  await expect(page.locator("[data-pruefung]")).toContainText("Prüfung der Shopseite");
  await expect(page.locator("[data-ergebnis]")).toContainText(/^Bisher: 0 Stück verkauft/);
  await page.goto("/automat");
  await expect(page.locator("[data-zustand]")).toHaveText("Ein Angebot ist live.");
  await page.getByText("So arbeitet der Automat").click();
  await expect(
    page.getByText(/Die Angebotsmail sendest du selbst|Mail von Hand/).first(),
  ).toBeVisible();
  const live = page.locator('[data-spalte="live"] [data-lauf]').filter({ hasText: PRODUCT.title });
  await expect(live.getByText(`bis ${untilText}`)).toBeVisible();
  await expect(live.getByText(/^Bisher: 0 Stück verkauft/)).toBeVisible();

  // Startseite: Angebotsbanner statt des ersten Banners, Preis von heute, Link mit ?angebot=1
  await page.goto(`${SHOP}/`);
  const banner = page.locator("[data-angebotsbanner]");
  await expect(banner).toBeVisible();
  await expect(
    banner.getByRole("heading", { name: `${PRODUCT.title} jetzt günstiger` }),
  ).toBeVisible();
  await expect(banner.getByText(/^799,20\s€$/)).toBeVisible();
  await expect(
    banner.getByText(/^20 % günstiger, weil das MHD am .* solange der Vorrat reicht$/),
  ).toBeVisible();
  await expect(page.locator('[data-wws="banner"]')).toHaveCount(0);
  // Dieselben Regeln wie die Prüfung des Workers, auf die echten Seiten angewendet
  const fetchPage = async (url: string) => {
    const response = await page.request.get(url);
    return { status: response.status(), html: await response.text() };
  };
  const checked = evaluateShopCheck(
    {
      product: await fetchPage(`${SHOP}/produkt/${PRODUCT.slug}?angebot=1`),
      home: await fetchPage(`${SHOP}/`),
    },
    {
      productSlug: PRODUCT.slug,
      offerPrice: 79920,
      percent: 20,
      bestBefore: addDays(berlinToday(), E2E_AUTOMAT_BATCHES[0].days),
    },
  );
  expect(checked.filter((i) => !i.ok)).toEqual([]);
  await banner.getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/produkt/${PRODUCT.slug}\\?angebot=1$`));
  // Sprint M17: „Banner hochladen“ in der Kachel springt zum Angebot auf dem Banner-Reiter
  await page.goto("/automat");
  await live.locator("[data-banner-link]").click();
  await expect(page).toHaveURL(/\/automat\/banner#banner-[0-9a-f-]{36}$/);
  await expect(page.getByText("Im Shop sichtbar")).toBeVisible();

  // Fertiges Banner (Sprint M16): hochladen mit Alternativtext – der Shop zeigt es so, wie es ist
  const own = page.locator("[data-fertiges-banner-form]");
  await own.getByLabel(/^Hochladen/).setInputFiles({
    name: "e2e-fertiges-banner.png",
    mimeType: "image/png",
    buffer: testPng(400),
  });
  await own.getByRole("button", { name: "Fertiges Banner verwenden" }).click();
  await expect(own.getByText(/Bitte einen Alternativtext/)).toBeVisible();
  await own.getByLabel(/^Hochladen/).setInputFiles({
    name: "e2e-fertiges-banner.png",
    mimeType: "image/png",
    buffer: testPng(400),
  });
  await own.getByLabel(/^Alternativtext/).fill("E2E fertiges Banner – 20 % günstiger");
  await own.getByRole("button", { name: "Fertiges Banner verwenden" }).click();
  await expect(own.getByText(/^Fertiges Banner gespeichert/)).toBeVisible();
  await page.goto(`${SHOP}/`);
  await expect(
    page
      .locator("[data-fertiges-banner]")
      .getByRole("img", { name: "E2E fertiges Banner – 20 % günstiger" }),
  ).toBeVisible();
  // In den Medien steht, wo es verwendet wird; dann wieder das erzeugte Banner
  await page.goto("/automat/banner");
  await page
    .locator("[data-fertiges-banner-form]")
    .getByRole("button", { name: "Wieder das erzeugte Banner" })
    .click();
  await expect(page.getByText("Wieder das erzeugte Banner.")).toBeVisible();
  await page.goto(`${SHOP}/`);
  await expect(page.locator("[data-fertiges-banner]")).toHaveCount(0);
  await expect(page.locator("[data-angebotsbanner]")).toBeVisible();

  // Eigener Mailserver: speichern, prüfen (Anmeldung + Testmail klappen über Mailpit)
  await page.goto("/einstellungen/e-mail");
  await page.getByLabel("Server (SMTP)").fill(MAIL.host);
  await page.getByLabel("Port").fill(String(MAIL.port));
  await page.getByLabel("Benutzername").fill(MAIL.username);
  await page.getByLabel("Passwort").fill(MAIL.password);
  await page.getByLabel("Absendername").fill(MAIL.fromName);
  await page.getByLabel("Absenderadresse").fill(MAIL.fromAddress);
  await page.getByLabel("DKIM-Selektor").fill(MAIL.dkimSelector);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/^Gespeichert\. Jetzt „Prüfen“/)).toBeVisible();
  await expect(page.getByText("Noch nicht geprüft").first()).toBeVisible();
  await page.getByRole("button", { name: "Prüfen und Testmail an mich" }).click();
  await expect(page.locator('[data-check="smtp"]').getByText("ok", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.locator('[data-check="testMail"]').getByText("ok", { exact: true }),
  ).toBeVisible();
  const check = await waitForMail("demo@wawisys.test", /dein Mailserver ist verbunden/);
  expect(check.text).toContain(MAIL.fromAddress);
  // DNS der Test-Domain ist lokal nicht einzurichten – „geprüft“ direkt setzen, plus Abonnenten
  const subscriber = `e2e-angebot-${Date.now()}${E2E_MAIL_ALLOWLIST}`;
  await withOwner(async (sql) => {
    await sql`update mail_servers set verified_at = now() where from_address = ${MAIL.fromAddress}`;
    await sql`insert into newsletter_subscribers (tenant_id, email, status, consent_text, unsubscribe_token)
      select id, ${subscriber}, 'subscribed', 'E2E', ${`e2e-${Date.now()}`} from tenants where slug = 'demo'`;
  });

  // Angebotsmail: Vorschau mit Preis von heute, Testmail an mich, Senden
  await page.goto("/automat");
  await page.locator('nav[aria-label="KI Automat"] a[href="/automat/mail"]').click();
  await expect(
    page.locator("[data-mail-server]").getByText("geprüft", { exact: true }),
  ).toBeVisible();
  const preview = page.frameLocator('iframe[title="Vorschau der Angebotsmail"]');
  await expect(preview.getByText(/799,20\s€/).first()).toBeVisible();
  await expect(preview.getByRole("link", { name: "Zum Angebot" })).toBeVisible();
  await page.getByRole("button", { name: "Testmail an mich" }).click();
  await expect(page.getByText("Testmail an demo@wawisys.test verschickt.")).toBeVisible();
  const testMail = await waitForMail("demo@wawisys.test", /^\[Test\]/);
  expect(testMail.text).toMatch(/799,20\s€/);
  acceptNextDialog(page);
  await page.getByRole("button", { name: /^An \d+ Abonnenten senden$/ }).click();
  // Statt des Knopfs steht jetzt der Versand mit Zahlen und „Versand stoppen“
  await expect(page.locator("[data-offer-mail]")).toBeVisible();
  const offer = await waitForMail(subscriber);
  expect(offer.text).toMatch(/799,20\s€ statt 999,00\s€/);
  expect(offer.text).toContain("solange der Vorrat reicht");
  expect(offer.html).toContain(`/produkt/${PRODUCT.slug}?angebot=1`);
  expect(offer.html).toContain("/newsletter/abmelden/");
  await page.reload();
  await expect(page.locator('[data-offer-mail="sent"]')).toBeVisible({ timeout: 30_000 });

  // Alles anhalten: Lauf gestoppt, das laufende Angebot endet – das Banner ist sofort weg
  await page.goto("/automat");
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Alles anhalten" }).click();
  await expect(page.getByText(/^Angehalten seit/)).toBeVisible();
  await expect(
    page
      .locator('[data-spalte="zuletzt"] [data-lauf]')
      .filter({ hasText: PRODUCT.title })
      .getByText("Gestoppt")
      .first(),
  ).toBeVisible();
  await page.goto(`${SHOP}/`);
  await expect(page.locator("[data-angebotsbanner]")).toHaveCount(0);
  await page.goto("/automat");

  // Einstellungen: Modus ändern (nur Inhaber), im Protokoll mit Namen
  await page.locator('nav[aria-label="KI Automat"] a[href="/automat/einstellungen"]').click();
  await page.getByRole("radio", { name: /Vollautomatisch/ }).check();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();

  await page.locator('nav[aria-label="KI Automat"] a[href="/automat/protokoll"]').click();
  for (const text of [
    "Testlauf gestartet",
    /^Vorschlag: E2E Automatenkekse, Charge E2E-AUTO-1/,
    "Banner: Vorlage „Foto als Hintergrund“",
    /^Termin geändert: live ab/,
    "Banner: fertiges Banner aus den Medien",
    "Freigegeben",
    // Endet zum eigenen Termin
    new RegExp(`^Live: Angebot läuft bis ${untilText.replace(/\./g, "\\.")}`),
    /^Angebotsmail gestartet: \d+ Empfänger/,
    /^Alles angehalten/,
    "MHD-Wochenangebot: Modus auf „Vollautomatisch“",
  ])
    await expect(page.getByText(text).first()).toBeVisible();

  // Fortsetzen (Inhaber)
  await page.locator('nav[aria-label="KI Automat"] a[href="/automat"]').click();
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Fortsetzen" }).click();
  await expect(page.getByText(/^An · Vollautomatisch|^Automat aus$/).first()).toBeVisible();
});

/*
 * Sprint M18: Angebot selbst anlegen – ohne Vorschlag des Automaten eine MHD-Charge mit festem
 * Rabatt und eigenem Termin. Danach steht der Hinweis zum fertigen Banner da, die Übersicht zeigt
 * das Angebot unter „Geplant“ als „selbst angelegt“. Termin nächste Woche, damit der Testlauf
 * dieser Woche unberührt bleibt; am Ende wird das Angebot gestoppt.
 */
test("Angebot selbst anlegen: Charge, Rabatt, Termin", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Angebot je Charge – einmal reicht");
  const start = addDays(berlinToday(), 7);
  try {
    await page.goto("/automat");
    await page.getByRole("link", { name: "Angebot selbst anlegen" }).first().click();
    await expect(page).toHaveURL(/\/automat\/neu$/);
    const form = page.locator('[data-eigenes-angebot="mhd"]');
    const option = form
      .locator("option")
      .filter({ hasText: `Charge ${E2E_AUTOMAT_BATCHES[0].number}` });
    await form.getByLabel("Charge").selectOption((await option.getAttribute("value"))!);
    await form.getByLabel("Rabatt in %").fill("25");
    // Ende vor dem Start geht nicht – die Eingaben bleiben stehen
    await form.getByLabel("Live ab").fill(start);
    await form.getByLabel("Endet am").fill(addDays(start, -1));
    await form.getByRole("button", { name: "Angebot anlegen" }).click();
    await expect(form.getByText("Das Ende liegt vor dem Start.")).toBeVisible();
    await form.getByLabel("Endet am").fill(addDays(start, 3));
    await form.getByRole("button", { name: "Angebot anlegen" }).click();
    await expect(page).toHaveURL(/\/automat\/banner\?neu=1#banner-[0-9a-f-]{36}$/);
    await expect(page.getByText(/^Angebot angelegt und freigegeben/)).toBeVisible();

    await page.goto("/automat");
    const tile = page
      .locator('[data-spalte="geplant"] [data-lauf]')
      .filter({ hasText: PRODUCT.title });
    await expect(tile.getByText(/selbst angelegt/)).toBeVisible();
    await expect(tile.getByText(/statt 999,00\s€ \(−25 %\)/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Alles anhalten" })).toBeVisible();
  } finally {
    await withOwner(
      (sql) => sql`update automation_runs set status = 'stopped' where origin = 'manual'
        and status in ('approved', 'live')`,
    );
  }
});
