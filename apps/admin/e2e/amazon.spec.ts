import { createServer, type IncomingMessage, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { ADMIN, AMAZON_FAKE, E2E_AMAZON_PRODUCT } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Abnahme Phase N5–N7 (Amazon) gegen einen Nachbau von Seller Central, Login with Amazon und
 * SP-API – die echte prüfen wir mit Lens App im Entwurf: freigeben (mit Anmelde-Adresse),
 * Produkt per EAN finden, Angebot einstellen, abgleichen (Bestellung kommt herein, Bestand
 * sinkt), versenden → Sendungsnummer an Amazon. Nur Desktop: ein Konto, ein Testartikel.
 */

test.describe.configure({ mode: "serial" });

const SELLER = "A1E2ESELLER";
const ASIN = "B0E2ETEE01";
const ORDER_ID = "302-0000000-0000001";
const BUYER_EMAIL = "e2e-amazon-kaeufer@wawisys.test";
let server: Server;
let productId = "";
let ordersOpen = false;
const received: { method: string; path: string; query: string; body: unknown }[] = [];

const order = {
  orderId: ORDER_ID,
  createdTime: new Date().toISOString(),
  lastUpdatedTime: new Date().toISOString(),
  salesChannel: { channelName: "AMAZON", marketplaceId: "A1PA6795UKMFR9" },
  buyer: { buyerName: "Anna Amazon", buyerEmail: BUYER_EMAIL },
  recipient: {
    deliveryAddress: {
      name: "Anna Amazon",
      addressLine1: "Paketweg 3",
      city: "Leipzig",
      postalCode: "04109",
      countryCode: "DE",
    },
  },
  fulfillment: { fulfillmentStatus: "UNSHIPPED", fulfilledBy: "MERCHANT" },
  orderItems: [
    {
      orderItemId: "e2e-item-1",
      quantityOrdered: 1,
      product: { asin: ASIN, sellerSku: E2E_AMAZON_PRODUCT.sku, title: "Tee bei Amazon" },
      proceeds: {
        proceedsTotal: { amount: "18.90", currencyCode: "EUR" },
        breakdowns: [
          { type: "ITEM", subtotal: { amount: "15.00", currencyCode: "EUR" } },
          { type: "SHIPPING", subtotal: { amount: "3.90", currencyCode: "EUR" } },
        ],
      },
    },
  ],
};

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

const sku = encodeURIComponent(E2E_AMAZON_PRODUCT.sku);

function route(method: string, path: string, query: URLSearchParams): [number, unknown] | string {
  // Seller Central: Zustimmung, dann Anmelde-Adresse der App, dann Bestätigung → Rücksprung
  if (path === "/apps/authorize/consent")
    return `${ADMIN}/api/amazon/anmelden?${new URLSearchParams({
      amazon_callback_uri: `${AMAZON_FAKE}/apps/authorize/confirm/amzn1.sellerapps.app.e2e`,
      amazon_state: "e2e-amazon-state",
      selling_partner_id: SELLER,
    })}`;
  if (path === "/apps/authorize/confirm/amzn1.sellerapps.app.e2e") {
    if (query.get("amazon_state") !== "e2e-amazon-state") return [400, { error: "amazon_state" }];
    return `${query.get("redirect_uri")}?${new URLSearchParams({
      state: query.get("state") ?? "",
      selling_partner_id: SELLER,
      spapi_oauth_code: "e2e-code",
    })}`;
  }
  if (path === "/auth/o2/token")
    return [200, { access_token: "Atza|e2e", expires_in: 3600, refresh_token: "Atzr|e2e" }];
  if (path === "/sellers/v1/marketplaceParticipations")
    return [
      200,
      {
        payload: [
          {
            marketplace: { id: "A1PA6795UKMFR9" },
            participation: { isParticipating: true },
            storeName: "E2E Teeladen",
          },
        ],
      },
    ];
  if (path === "/catalog/2022-04-01/items")
    return [
      200,
      query.get("identifiers") === E2E_AMAZON_PRODUCT.ean
        ? {
            numberOfResults: 1,
            items: [
              {
                asin: ASIN,
                summaries: [
                  { marketplaceId: "A1PA6795UKMFR9", itemName: "Tee bei Amazon", brand: "E2E" },
                ],
              },
            ],
          }
        : { numberOfResults: 0, items: [] },
    ];
  if (path === `/catalog/2022-04-01/items/${ASIN}`)
    return [
      200,
      { asin: ASIN, summaries: [{ marketplaceId: "A1PA6795UKMFR9", itemName: "Tee bei Amazon" }] },
    ];
  if (path === `/listings/2021-08-01/items/${SELLER}/${sku}`)
    return [
      200,
      { sku: E2E_AMAZON_PRODUCT.sku, status: "ACCEPTED", submissionId: "e2e", issues: [] },
    ];
  if (path === "/orders/2026-01-01/orders")
    return [
      200,
      {
        orders: ordersOpen ? [order] : [],
        lastUpdatedBefore: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
      },
    ];
  if (path === `/orders/2026-01-01/orders/${ORDER_ID}`) return [200, { order }];
  if (path === `/orders/v0/orders/${ORDER_ID}/shipmentConfirmation`) return [204, null];
  return [
    404,
    { errors: [{ code: "NotFound", message: `Nachbau kennt ${method} ${path} nicht` }] },
  ];
}

test.beforeEach(async ({ context }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Amazon-Konto, ein Testartikel – einmal reicht");
  await blockForeignHosts(context);
});

test.beforeAll(async () => {
  server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", AMAZON_FAKE);
      const body = await readBody(req);
      received.push({
        method: req.method ?? "GET",
        path: url.pathname,
        query: url.search,
        body,
      });
      const answer = route(req.method ?? "GET", url.pathname, url.searchParams);
      if (typeof answer === "string") {
        res.writeHead(302, { location: answer }).end();
        return;
      }
      const [status, json] = answer;
      if (json === null) res.writeHead(status).end();
      else res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
    })();
  });
  await new Promise<void>((resolve) => server.listen(Number(new URL(AMAZON_FAKE).port), resolve));
  const [row] = await withOwner(
    (sql) => sql<{ id: string }[]>`
      select p.id from products p join tenants t on t.id = p.tenant_id
      where t.slug = 'demo' and p.slug = ${E2E_AMAZON_PRODUCT.slug}`,
  );
  if (!row) throw new Error("Testartikel fehlt – global-setup.ts");
  productId = row.id;
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  // Verbindung gleich trennen: sonst gleicht der Worker gegen den beendeten Nachbau ab
  await withOwner(
    (sql) => sql`delete from marketplace_connections where account_id = ${SELLER}
      and tenant_id = (select id from tenants where slug = 'demo')`,
  );
});

test("Amazon freigeben, Angebot per EAN einstellen, Bestellung holen und Versand melden", async ({
  page,
}) => {
  await page.goto("/einstellungen/marktplaetze");
  await page.getByRole("button", { name: "Mit Amazon verbinden" }).click();
  await expect(page.getByText("Amazon ist verbunden.")).toBeVisible();
  await expect(page.getByText("Verbunden mit E2E Teeladen")).toBeVisible();
  const token = received.find((r) => r.path === "/auth/o2/token");
  expect(new URLSearchParams(String(token?.body)).get("redirect_uri")).toBe(
    `${ADMIN}/api/amazon/verbinden`,
  );

  // Angebot: wawisys findet das Produkt über die EAN
  await page.goto(`/artikel/${productId}`);
  await page.getByRole("link", { name: "Bei Amazon verkaufen" }).click();
  await expect(page.getByText("Bei Amazon zur EAN gefunden:")).toBeVisible();
  await expect(page.getByLabel("Amazon-Produkt (ASIN)")).toHaveValue(ASIN);
  await page.getByRole("button", { name: "Bei Amazon einstellen" }).click();
  await expect(page.getByText("An Amazon übertragen.")).toBeVisible();
  await expect(page.getByText("übertragen: 4 Stück")).toBeVisible();
  const put = received.find((r) => r.method === "PUT" && r.path.startsWith("/listings/"));
  expect(put?.body).toMatchObject({
    productType: "PRODUCT",
    requirements: "LISTING_OFFER_ONLY",
    attributes: {
      merchant_suggested_asin: [{ value: ASIN }],
      purchasable_offer: [{ currency: "EUR", our_price: [{ schedule: [{ value_with_tax: 15 }] }] }],
      fulfillment_availability: [{ fulfillment_channel_code: "DEFAULT", quantity: 4 }],
    },
  });

  // Amazon-Bestellung abholen
  ordersOpen = true;
  await page.goto("/einstellungen/marktplaetze");
  await page.getByRole("button", { name: "Jetzt abgleichen" }).last().click();
  await expect(page.getByText("Abgleich mit Amazon ist gelaufen.")).toBeVisible();
  await expect(page.getByText("Beim letzten Abgleich")).toHaveCount(0);
  const imported = await withOwner(
    (sql) => sql<{ id: string; total: number; status: string; customer_id: string | null }[]>`
      select id, total, status, customer_id from orders
      where channel = 'amazon' and channel_order_id = ${ORDER_ID}`,
  );
  expect(imported).toHaveLength(1);
  expect(imported[0]).toMatchObject({ total: 1890, status: "paid", customer_id: null });

  await page.goto(`/bestellungen/${imported[0]!.id}`);
  await expect(page.getByText(`Amazon-Bestellung ${ORDER_ID}`).first()).toBeVisible();
  await expect(page.getByText("Bei Amazon bezahlt")).toBeVisible();
  await page.getByLabel("Versanddienst").selectOption("dhl");
  await page.getByLabel("Sendungsnummer (optional)").fill("00340434161094042558");
  await page.getByRole("button", { name: "Als versendet markieren" }).click();
  await expect(page.getByRole("button", { name: "Sendungsnummer speichern" })).toBeVisible();

  // Nächster Abgleich: Versand und neuer Bestand (4 − 1) zu Amazon
  await page.goto("/einstellungen/marktplaetze");
  await page.getByRole("button", { name: "Jetzt abgleichen" }).last().click();
  await expect(page.getByText("Abgleich mit Amazon ist gelaufen.")).toBeVisible();
  const shipped = received.filter((r) => r.path.endsWith("/shipmentConfirmation"));
  expect(shipped).toHaveLength(1);
  expect(shipped[0]!.body).toMatchObject({
    marketplaceId: "A1PA6795UKMFR9",
    packageDetail: {
      carrierCode: "DHL",
      trackingNumber: "00340434161094042558",
      orderItems: [{ orderItemId: "e2e-item-1", quantity: 1 }],
    },
  });
  const patch = received.filter((r) => r.method === "PATCH").at(-1);
  expect(patch?.body).toMatchObject({
    patches: [{ path: "/attributes/fulfillment_availability", value: [{ quantity: 3 }] }, {}],
  });
});
