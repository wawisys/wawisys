import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { WECLAPP_FAKE } from "./constants";
import { blockForeignHosts } from "./helpers";

/*
 * Abnahme Phase I „Archiv aus weclapp“ gegen einen Nachbau der REST-API v2 (die echte API
 * gleichen wir beim ersten Umzug ab): verbinden, Kunden übernehmen, Archiv übernehmen, dann unter
 * Bestellungen → Archiv suchen, Beleg mit Original-PDF öffnen und beim Kunden wiederfinden.
 * Der Teardown räumt Belege (Nummern E2E-…), Verbindung und Kunden (e2e-…@wawisys.test) weg.
 */

test.describe.configure({ mode: "serial" });

const EMAIL = "e2e-archiv@wawisys.test";
const DAY = Date.UTC(2024, 4, 3, 10);
let server: Server;
let pdf: Uint8Array;

const address = {
  firstName: "Erika",
  lastName: "Archiv",
  street1: "Altweg 7",
  zipcode: "20095",
  city: "Hamburg",
  countryCode: "DE",
};

const ROUTES: Record<string, unknown> = {
  "user/currentUser": { result: { id: "u1" } },
  "currency/companyCurrency": { result: { id: "eur", name: "EUR" } },
  "article/count": { result: 0 },
  "salesChannel/activeSalesChannels": { result: [{ key: "GROSS1" }] },
  "tax/findSalesTax": { result: { taxValue: "19" } },
  tax: { result: [{ id: "t19", taxValue: "19" }] },
  party: {
    result: [
      {
        id: "e2e-party-1",
        customerNumber: "K-1",
        partyType: "PERSON",
        ...address,
        email: EMAIL,
        addresses: [{ id: "a1", ...address, primaryAddress: true, invoiceAddress: true }],
      },
    ],
  },
  salesOrder: {
    result: [
      {
        id: "e2e-so-1",
        orderNumber: "E2E-AB-1001",
        orderDate: DAY,
        status: "SHIPPED",
        customerId: "e2e-party-1",
        invoiceAddress: address,
        orderItems: [
          {
            articleNumber: "ALT-1",
            title: "Alter Pullover",
            quantity: "2",
            netAmount: "100.84",
            grossAmount: "120.00",
            taxId: "t19",
          },
        ],
        netAmount: "100.84",
        grossAmount: "120.00",
        recordCurrencyName: "EUR",
      },
    ],
  },
  salesInvoice: {
    result: [
      {
        id: "e2e-si-1",
        invoiceNumber: "E2E-RE-2024-17",
        invoiceDate: DAY + 86_400_000,
        status: "PAID",
        salesInvoiceType: "STANDARD_INVOICE",
        salesOrders: [{ id: "e2e-so-1" }],
        customerId: "e2e-party-1",
        invoiceAddress: address,
        netAmount: "100.84",
        grossAmount: "120.00",
      },
    ],
  },
};

test.beforeAll(async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  page.drawText("Rechnung E2E-RE-2024-17 aus weclapp", {
    x: 50,
    y: 700,
    font: await doc.embedFont(StandardFonts.Helvetica),
  });
  pdf = await doc.save();
  server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", WECLAPP_FAKE);
    const path = url.pathname.replace("/webapp/api/v2/", "");
    if (path === "salesInvoice/id/e2e-si-1/downloadLatestSalesInvoicePdf") {
      res.writeHead(200, { "Content-Type": "application/pdf" }).end(Buffer.from(pdf));
      return;
    }
    // Seite 2 und alles Unbekannte: leere Liste bzw. 404
    const body = url.searchParams.get("page") === "2" ? { result: [] } : ROUTES[path];
    if (body === undefined) {
      const list = !path.includes("/");
      res
        .writeHead(list ? 200 : 404, { "Content-Type": "application/json" })
        .end(list ? JSON.stringify({ result: [] }) : "{}");
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(Number(new URL(WECLAPP_FAKE).port), resolve));
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Archiv aus weclapp übernehmen, suchen und beim Kunden finden", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "Ein Lauf genügt – der Nachbau ist geteilt");
  await page.goto("/einstellungen/umzug/weclapp");

  // Verbinden (der Nachbau nimmt jeden Token) und Kunden übernehmen. Eine schon bestehende
  // weclapp-Verbindung (Handtest) lassen wir in Ruhe – der Teardown räumt nur die eigene weg.
  test.skip(
    !(await page.getByLabel("weclapp-Adresse").isVisible()),
    "Demo-Shop hat schon eine eigene weclapp-Verbindung",
  );
  await page.getByLabel("weclapp-Adresse").fill("e2e-archiv");
  await page.getByLabel("API-Token").fill("e2e-token-0000-0000-0000");
  await page.getByRole("button", { name: "Verbinden" }).click();
  await expect(
    page.getByRole("heading", { name: "Aufträge und Rechnungen als Archiv" }),
  ).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /^(Import starten|Erneut abgleichen)$/ }).click();
  await expect(page.getByText("Letzter Import")).toBeVisible({ timeout: 60_000 });

  // Archiv übernehmen
  await page.getByLabel("Von").fill("2024-01-01");
  await page.getByLabel("Bis").fill("2024-12-31");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /^Archiv (übernehmen|erneut abgleichen)$/ }).click();
  await expect(page.getByText(/1 Aufträge · 1 Rechnungen · 0 Gutschriften/)).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText(/PDFs: (1 neu, 0|0 neu, 1) schon da, 1 ohne PDF/)).toBeVisible();

  // Bestellungen → Archiv: suchen und öffnen
  await page.goto("/bestellungen");
  await page.getByRole("link", { name: "Archiv" }).click();
  await page.getByRole("searchbox", { name: "Suchen" }).fill("E2E-RE");
  await page.getByRole("button", { name: "Suchen" }).click();
  await page.getByRole("link", { name: /E2E-RE-2024-17/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Rechnung E2E-RE-2024-17" }),
  ).toBeVisible();
  await expect(page.getByText("04.05.2024")).toBeVisible();
  const original = await page.request.get(
    (await page.getByRole("link", { name: "Original-PDF" }).getAttribute("href"))!,
  );
  expect(original.headers()["content-type"]).toBe("application/pdf");
  expect((await original.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // Zugehöriger Auftrag mit Positionen, dann beim Kunden
  await page.getByRole("link", { name: /Auftrag E2E-AB-1001/ }).click();
  await expect(page.getByRole("cell", { name: /Alter Pullover/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Gesamt/ })).toContainText("120,00 €");
  await page.getByRole("link", { name: "Zum Kunden" }).click();
  await expect(page.getByRole("heading", { name: "Frühere Bestellungen (Archiv)" })).toBeVisible();
  await expect(page.getByRole("link", { name: /E2E-AB-1001/ })).toBeVisible();
});
