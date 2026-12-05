import { defineConfig, devices } from "@playwright/test";

/*
 * Browser-Tests (Sprint K4) gegen den lokalen Shop im Pfad-Modus (localhost:3101/s/demo) mit
 * der Entwicklungs-DB. Fremde Hosts beantworten die Tests selbst – es geht nichts an echte
 * Dienste. Start: `pnpm --filter @wawisys/storefront e2e` (Docker und Seed müssen laufen).
 */
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://localhost:3101", trace: "retain-on-failure" },
  projects: [
    { name: "mobil", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3101/health",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
