import { createServer, type IncomingMessage, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { ADMIN, E2E_OTTO_PRODUCT, OTTO_FAKE } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Abnahme Phase N8–N10 (OTTO) gegen einen Nachbau von OTTO Partner Connect und der OTTO Market
 * API – die echte prüfen wir mit Lens App in der Sandbox: App installieren und anmelden,
 * Versandprofil und Produktsicherheit, Kategorie und Marke suchen, Artikel übertragen (OTTO
 * nimmt ihn an), abgleichen (Bestellung kommt herein, Bestand sinkt), versenden mit
 * Retouren-Sendungsnummer → Versand an OTTO. Nur Desktop: ein Konto, ein Testartikel.
 */

test.describe.configure({ mode: "serial" });

const PARTNER = "E2E-PARTNER";
const ORDER_NUMBER = "E2EOTTO001";
const SALES_ORDER = "5f2b1c9e-0000-4000-8000-00000000e2e1";
const BUYER_EMAIL = "e2e-otto-kaeufer@wawisys.test";
let server: Server;
let productId = "";
let ordersOpen = false;
let shipped = false;
const received: { method: string; path: string; query: URLSearchParams; body: unknown }[] = [];

/** Token des Händlers: ein JWT mit Partner-ID (wawisys liest sie nur zur Anzeige) */
const userToken = [
  Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url"),
  Buffer.from(JSON.stringify({ partnerId: PARTNER })).toString("base64url"),
  "sig",
].join(".");

const position = (id: string) => ({
  positionItemId: id,
  fulfillmentStatus: shipped ? "SENT" : "PROCESSABLE",
  itemValueGrossPrice: { amount: 12.9, currency: "EUR" },
  product: { sku: E2E_OTTO_PRODUCT.sku, productTitle: "Kaffee bei OTTO", articleNumber: "A1" },
});

const order = () => ({
  salesOrderId: SALES_ORDER,
  orderNumber: ORDER_NUMBER,
  orderDate: new Date().toISOString(),
  lastModifiedDate: new Date().toISOString(),
  orderLifecycleInformation: { lifecycleChangeDate: new Date().toISOString() },
  positionItems: [position("e2e-pos-1"), position("e2e-pos-2")],
  deliveryAddress: {
    salutation: "MS",
    firstName: "Olga",
    lastName: "Otto",
    street: "Werner-Otto-Straße",
    houseNumber: "1",
    zipCode: "22179",
    city: "Hamburg",
    countryCode: "DEU",
    email: BUYER_EMAIL,
  },
  initialDeliveryFees: [
    {
      name: "DELIVERY_FEE_STANDARD",
      deliveryFeeAmount: { amount: 4.95, currency: "EUR" },
      positionItemIds: ["e2e-pos-1", "e2e-pos-2"],
      vatRate: 19,
    },
  ],
});

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

function route(method: string, path: string, query: URLSearchParams): [number, unknown] | string {
  // Partner Connect: Installation → Post-Installation-Redirect mit state
  if (path === "/apps/app-e2e/install")
    return `${ADMIN}/api/otto/anmelden?${new URLSearchParams({ state: query.get("state") ?? "" })}`;
  // Anmeldung bei OTTO → Authorization Callback mit code
  if (path === "/oauth2/auth") {
    if (query.get("scope") !== "installation partnerId") return [400, { error: "scope" }];
    return `${query.get("redirect_uri")}?${new URLSearchParams({
      code: "e2e-code",
      state: query.get("state") ?? "",
    })}`;
  }
  if (path === "/oauth2/token") return [200, { access_token: userToken, expires_in: 1800 }];
  if (path === "/v1/apps/app-e2e/installation")
    return [200, { installationId: "e2e-installation", appVersion: "V1" }];
  if (path === "/v1/apps/app-e2e/installations/e2e-installation/accessToken")
    return [200, { access_token: "e2e-install-token", expires_in: 1800 }];
  if (path === "/v1/shipping-profiles")
    return [
      200,
      {
        results: [
          {
            shippingProfileId: "0c9e3c4e-0000-4000-8000-00000000e2e1",
            shippingProfileName: "Paket Standard",
            deliveryType: "PARCEL",
            workingDays: ["MONDAY"],
            orderCutoff: "14:00",
            defaultProcessingTime: 1,
            transportTime: 2,
          },
        ],
      },
    ];
  if (path === "/v5/products/categories") {
    const group = {
      categoryGroup: "Kaffee & Tee",
      categories: ["Kaffee", "Kaffeepads"],
      variationThemes: [],
      attributes: [
        { name: "Röstgrad", relevance: "HIGH", allowedValues: ["hell", "mittel", "dunkel"] },
        { name: "Herkunft", relevance: "LOW" },
      ],
      additionalRequirements: [],
    };
    return [200, { categoryGroups: [group], links: [] }];
  }
  if (path === "/v5/products/brands")
    return [200, { brands: [{ id: "E2EBRAND", name: "E2E Rösterei", usable: true }], links: [] }];
  if (path === "/v5/products" && method === "POST")
    return [
      202,
      { state: "pending", links: [{ rel: "self", href: "/v5/products/update-tasks/e2e-task" }] },
    ];
  if (path === "/v5/products/update-tasks/e2e-task")
    return [200, { state: "done", total: 1, succeeded: 1, failed: 0, unchanged: 0 }];
  if (path === "/v1/availability/product-delivery-information") return [202, { results: [] }];
  if (path === "/v5/products/active-status") return [202, { state: "pending", links: [] }];
  if (path === "/v1/availability/quantities") return [200, { results: [] }];
  if (path === "/v5/products/prices")
    return [
      202,
      { state: "pending", links: [{ rel: "self", href: "/v5/products/update-tasks/p" }] },
    ];
  if (path === "/v4/orders") return [200, { resources: ordersOpen ? [order()] : [], links: [] }];
  if (path === `/v4/orders/${ORDER_NUMBER}`) return [200, order()];
  if (path === "/v1/shipments" && method === "POST") {
    shipped = true;
    return [201, { shipmentId: "e2e-shipment" }];
  }
  return [
    404,
    { errors: [{ title: "NOT_FOUND", detail: `Nachbau kennt ${method} ${path} nicht` }] },
  ];
}

test.beforeEach(async ({ context }, info) => {
  test.skip(info.project.name !== "desktop", "Ein OTTO-Konto, ein Testartikel – einmal reicht");
  await blockForeignHosts(context);
});

test.beforeAll(async () => {
  server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", OTTO_FAKE);
      const body = await readBody(req);
      received.push({
        method: req.method ?? "GET",
        path: url.pathname,
        query: url.searchParams,
        body,
      });
      const answer = route(req.method ?? "GET", url.pathname, url.searchParams);
      if (typeof answer === "string") {
        res.writeHead(302, { location: answer }).end();
        return;
      }
      const [status, json] = answer;
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
    })();
  });
  await new Promise<void>((resolve) => server.listen(Number(new URL(OTTO_FAKE).port), resolve));
  const [row] = await withOwner(
    (sql) => sql<{ id: string }[]>`
      select p.id from products p join tenants t on t.id = p.tenant_id
      where t.slug = 'demo' and p.slug = ${E2E_OTTO_PRODUCT.slug}`,
  );
  if (!row) throw new Error("Testartikel fehlt – global-setup.ts");
  productId = row.id;
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  // Verbindung gleich trennen: sonst gleicht der Worker gegen den beendeten Nachbau ab
  await withOwner(
    (sql) => sql`delete from marketplace_connections where account_id = ${PARTNER}
      and tenant_id = (select id from tenants where slug = 'demo')`,
  );
});

test("OTTO installieren, Artikel übertragen, Bestellung holen und Versand mit Retoure melden", async ({
  page,
}) => {
  await page.goto("/einstellungen/marktplaetze");
  await page.getByRole("button", { name: "Mit OTTO verbinden" }).click();
  await expect(page.getByText("OTTO ist verbunden.")).toBeVisible();
  await expect(page.getByText(`Verbunden mit Partner ${PARTNER}`)).toBeVisible();
  const exchange = received.find(
    (r) => r.path === "/oauth2/token" && String(r.body).includes("authorization_code"),
  );
  expect(new URLSearchParams(String(exchange?.body)).get("redirect_uri")).toBe(
    `${ADMIN}/api/otto/verbinden`,
  );

  // Versandprofil und Produktsicherheit (Firma ist vorbefüllt, E-Mail fehlt noch)
  await page.getByLabel("Versandprofil bei OTTO").selectOption({ label: "Paket Standard" });
  await page.getByLabel("E-Mail", { exact: true }).fill("info@e2e-shop.test");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert. Gilt für alle OTTO-Angebote.")).toBeVisible();

  // Artikel: Kategorie und Marke suchen, Merkmal wählen, einstellen
  await page.goto(`/artikel/${productId}`);
  await page.getByRole("link", { name: "Bei OTTO verkaufen" }).click();
  await page.getByLabel("OTTO-Kategorie suchen").fill("Kaffee");
  await page.getByRole("button", { name: "Suchen" }).first().click();
  await page.getByRole("link", { name: /^Kaffee\s*Kaffee & Tee$/ }).click();
  await expect(page.getByText("Gewählt: Kaffee (Kaffee & Tee)")).toBeVisible();
  await page.getByLabel("Marke suchen").fill("E2E");
  await page.getByRole("button", { name: "Suchen" }).last().click();
  await page.getByRole("link", { name: "E2E Rösterei" }).click();
  await page.getByLabel("Röstgrad").selectOption("mittel");
  await page.getByRole("button", { name: "Bei OTTO einstellen" }).click();
  await expect(page.getByText("Von OTTO angenommen.")).toBeVisible();
  await expect(page.getByText("Online bei OTTO")).toBeVisible();
  const upload = received.find((r) => r.method === "POST" && r.path === "/v5/products");
  expect(upload?.body).toMatchObject([
    {
      sku: E2E_OTTO_PRODUCT.sku,
      ean: E2E_OTTO_PRODUCT.ean,
      productDescription: {
        category: "Kaffee",
        brandId: "E2EBRAND",
        attributes: [{ name: "Röstgrad", values: ["mittel"] }],
      },
      pricing: { standardPrice: { amount: 12.9, currency: "EUR" }, vat: "FULL" },
      compliance: {
        productSafety: { addresses: [{ email: "info@e2e-shop.test", roles: ["DISTRIBUTOR"] }] },
      },
    },
  ]);
  const image = (upload?.body as { mediaAssets: { location: string }[] }[])[0]!.mediaAssets[0]!;
  expect(image.location).toMatch(/\/media\/e2e\/e2e-ottoartikel-320\.jpg$/);
  expect(
    received.find((r) => r.path === "/v1/availability/product-delivery-information")?.body,
  ).toEqual([
    {
      sku: E2E_OTTO_PRODUCT.sku,
      shippingProfileId: "0c9e3c4e-0000-4000-8000-00000000e2e1",
      processingTime: "DEFAULT",
    },
  ]);

  // Abgleich: Bestand zu OTTO, Bestellung von OTTO
  ordersOpen = true;
  await page.goto("/einstellungen/marktplaetze");
  await page.getByRole("button", { name: "Jetzt abgleichen" }).last().click();
  await expect(page.getByText("Abgleich mit OTTO ist gelaufen.")).toBeVisible();
  await expect(page.getByText("Beim letzten Abgleich")).toHaveCount(0);
  expect(received.find((r) => r.path === "/v1/availability/quantities")?.body).toEqual([
    { sku: E2E_OTTO_PRODUCT.sku, quantity: E2E_OTTO_PRODUCT.stock },
  ]);
  const imported = await withOwner(
    (sql) => sql<{ id: string; total: number; status: string; customer_id: string | null }[]>`
      select id, total, status, customer_id from orders
      where channel = 'otto' and channel_order_id = ${ORDER_NUMBER}`,
  );
  expect(imported).toHaveLength(1);
  expect(imported[0]).toMatchObject({ total: 2 * 1290 + 495, status: "paid", customer_id: null });

  // Versenden mit Retouren-Sendungsnummer
  await page.goto(`/bestellungen/${imported[0]!.id}`);
  await expect(page.getByText(`OTTO-Bestellung ${ORDER_NUMBER}`).first()).toBeVisible();
  await expect(page.getByText("Bei OTTO bezahlt")).toBeVisible();
  // Zwei Stück: daneben steht „Teilweise versenden“ mit denselben Feldern – das erste ist der Versand
  await page.getByLabel("Versanddienst").first().selectOption("dhl");
  await page.getByLabel("Sendungsnummer (optional)").first().fill("00340434161094042558");
  await page.getByLabel("Retoure mit").first().selectOption("dhl");
  await page.getByLabel("Retouren-Sendungsnummer").first().fill("RT00340434161094");
  await page.getByRole("button", { name: "Als versendet markieren" }).click();
  await expect(page.getByRole("button", { name: "Sendungsnummer speichern" })).toBeVisible();

  // Nächster Abgleich: Versand und neuer Bestand (6 − 2) zu OTTO
  await page.goto("/einstellungen/marktplaetze");
  await page.getByRole("button", { name: "Jetzt abgleichen" }).last().click();
  await expect(page.getByText("Abgleich mit OTTO ist gelaufen.")).toBeVisible();
  await expect(page.getByText("Beim letzten Abgleich")).toHaveCount(0);
  const shipments = received.filter((r) => r.method === "POST" && r.path === "/v1/shipments");
  expect(shipments).toHaveLength(1);
  expect(shipments[0]!.body).toMatchObject({
    trackingKey: { carrier: "DHL", trackingNumber: "00340434161094042558" },
    shipFromAddress: { countryCode: "DEU" },
    positionItems: [
      {
        positionItemId: "e2e-pos-1",
        salesOrderId: SALES_ORDER,
        returnTrackingKey: { carrier: "DHL", trackingNumber: "RT00340434161094" },
      },
      { positionItemId: "e2e-pos-2", salesOrderId: SALES_ORDER },
    ],
  });
  const quantities = received.filter((r) => r.path === "/v1/availability/quantities").at(-1);
  expect(quantities?.body).toEqual([
    { sku: E2E_OTTO_PRODUCT.sku, quantity: E2E_OTTO_PRODUCT.stock - 2 },
  ]);
});
