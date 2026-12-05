import { expect, test } from "@playwright/test";
import { ADMIN } from "./constants";
import { blockForeignHosts, linkFrom, openSection, unique, waitForMail } from "./helpers";

/*
 * Abnahme C7 – Team-Einladung: Mehr → Team, Person einladen, Link aus der Mail öffnen und die
 * Einladung mit neuem Konto annehmen. Die Mail landet lokal in Mailpit.
 */

test("Person einladen, Link aus der Mail öffnen, Einladung annehmen", async ({
  page,
  browser,
}, info) => {
  await blockForeignHosts(page.context());
  const email = `e2e-team-${unique(info).toLowerCase()}@wawisys.test`;

  await openSection(page, "Einstellungen");
  await page.getByRole("main").getByRole("link", { name: "Team", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Team" })).toBeVisible();
  await page.getByRole("textbox", { name: "E-Mail-Adresse" }).fill(email);
  await page.getByRole("radio", { name: /^Lager / }).check();
  await page.getByRole("button", { name: "Einladung schicken" }).click();
  await expect(page.getByText(`Einladung an ${email} verschickt.`)).toBeVisible();
  await expect(page.getByText(new RegExp(`^${email} · Lager · gilt bis`))).toBeVisible();

  // Link aus der Mail in einem Browser ohne Anmeldung öffnen
  const mail = await waitForMail(email);
  const link = linkFrom(mail, /\/einladung\/[^/?#]+$/);
  expect(link.startsWith(`${ADMIN}/einladung/`)).toBe(true);
  const guest = await browser.newContext({
    ...info.project.use,
    baseURL: ADMIN,
    storageState: { cookies: [], origins: [] },
  });
  await blockForeignHosts(guest);
  const invitee = await guest.newPage();
  await invitee.goto(link);
  await expect(invitee.getByRole("heading", { name: "Einladung von Demo GmbH" })).toBeVisible();
  await expect(invitee.getByText(/Rolle\s+Lager/)).toBeVisible();
  await expect(invitee.getByLabel("E-Mail-Adresse")).toHaveValue(email);
  await invitee.getByLabel("Dein Name").fill("E2E Teammitglied");
  await invitee.getByLabel("Passwort").fill("e2e-team-passwort");
  await invitee.getByRole("button", { name: "Konto anlegen und beitreten" }).click();
  await invitee.waitForURL(`${ADMIN}/`);
  // Rolle Lager: Lager ja, Team-Verwaltung nein
  await invitee.goto("/lager");
  await expect(invitee.getByRole("heading", { level: 1, name: "Lager" })).toBeVisible();
  await invitee.goto(link);
  await expect(invitee.getByText("Diese Einladung wurde schon angenommen.")).toBeVisible();
  await guest.close();

  // Inhaber sieht die Person im Team, die Einladung ist nicht mehr offen
  await page.reload();
  await expect(page.getByText(new RegExp(`^${email} · Lager · seit`))).toBeVisible();
  await expect(page.getByRole("heading", { name: "Offene Einladungen" })).toBeHidden();
  await expect(page.getByText(`${email} beigetreten (Lager)`)).toBeVisible();
});
