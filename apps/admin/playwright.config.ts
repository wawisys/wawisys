import { defineConfig, devices } from "@playwright/test";
import {
  AMAZON_FAKE,
  E2E_MAIL_ALLOWLIST,
  EBAY_FAKE,
  OPERATOR,
  OTTO_FAKE,
  STATE,
  WECLAPP_FAKE,
} from "./e2e/constants";

/*
 * Browsertests der Abnahmen (Verwaltung auf 3100, Demo-Shop im Pfad-Modus auf 3101/s/demo) gegen
 * die Entwicklungs-DB. Angemeldet ist der Demo-Inhaber aus dem Seed (storageState aus
 * e2e/global-setup.ts). Fremde Hosts beantworten die Tests selbst – es geht nichts an echte Dienste.
 * Start: `pnpm --filter @wawisys/admin e2e` (Docker, Seed und Mailpit auf 1027/8027 müssen laufen).
 */
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: "http://localhost:3100",
    storageState: STATE.demo,
    trace: "retain-on-failure",
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
  },
  projects: [
    { name: "mobil", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      // Betreiber-Bereich: die Testadresse muss in OPERATOR_EMAILS stehen
      command: "pnpm dev",
      url: "http://localhost:3100/health",
      env: {
        OPERATOR_EMAILS: [process.env.OPERATOR_EMAILS, OPERATOR.email].filter(Boolean).join(","),
        // weclapp-Nachbau für das Archiv (e2e/archiv.spec.ts startet ihn)
        WECLAPP_TEST_URL: WECLAPP_FAKE,
        // eBay-Nachbau (e2e/ebay.spec.ts startet ihn) mit Schlüsseln nur für den Test
        EBAY_TEST_URL: EBAY_FAKE,
        EBAY_CLIENT_ID: "e2e-client",
        EBAY_CLIENT_SECRET: "e2e-secret",
        EBAY_RUNAME: "e2e-runame",
        AMAZON_TEST_URL: AMAZON_FAKE,
        AMAZON_APP_ID: "amzn1.sellerapps.app.e2e",
        AMAZON_CLIENT_ID: "e2e-amazon-client",
        AMAZON_CLIENT_SECRET: "e2e-amazon-secret",
        OTTO_TEST_URL: OTTO_FAKE,
        OTTO_APP_ID: "app-e2e",
        OTTO_CLIENT_ID: "e2e-otto-client",
        OTTO_CLIENT_SECRET: "e2e-otto-secret",
        OTTO_INSTALL_URL: `${OTTO_FAKE}/apps/app-e2e/install`,
        // Angebotsmail (automat.spec.ts) nur an Test-Abonnenten; Mailpit fängt sie ab
        MAIL_ALLOWLIST: E2E_MAIL_ALLOWLIST,
      },
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: "pnpm --filter @wawisys/storefront dev",
      url: "http://localhost:3101/health",
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
