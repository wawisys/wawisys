import { createServer, type IncomingMessage, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { ADMIN, E2E_EBAY_OLD, E2E_EBAY_PRODUCT, E2E_EBAY_SHIRT, EBAY_FAKE } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Abnahme Phase N (eBay) gegen einen Nachbau der eBay-APIs – die echten prüfen wir mit Lens
 * Sandbox-Schlüsseln: verbinden, Versandort einrichten, Richtlinien wählen, Artikel einstellen,
 * abgleichen (eBay-Bestellung kommt herein, Bestand sinkt), versenden → Sendungsnummer an eBay.
 * Nur Desktop: ein Konto, ein Testartikel. Der Teardown räumt Verbindung, Artikel und Bestellung.
 */

test.describe.configure({ mode: "serial" });

const ORDER_ID = "E2E-12-34567-89012";
const BUYER_EMAIL = "e2e-ebay-kaeufer@wawisys.test";
let server: Server;
let productId = "";
let shirtId = "";
let oldId = "";
let previousPhone: string | null = null;
let ordersOpen = false;
let locationExists = false;
const received: { method: string; path: string; body: unknown }[] = [];

const order = {
  orderId: ORDER_ID,
  creationDate: new Date().toISOString(),
  orderPaymentStatus: "PAID",
  cancelStatus: { cancelState: "NONE_REQUESTED" },
  buyer: {
    username: "e2e_kaeufer",
    buyerRegistrationAddress: {
      fullName: "Erika Ebay",
      email: BUYER_EMAIL,
      contactAddress: {
        addressLine1: "Marktweg 1",
        city: "Köln",
        postalCode: "50667",
        countryCode: "DE",
      },
    },
  },
  pricingSummary: { deliveryCost: { value: "4.90", currency: "EUR" } },
  fulfillmentStartInstructions: [
    {
      shippingStep: {
        shipTo: {
          fullName: "Erika Ebay",
          email: BUYER_EMAIL,
          contactAddress: {
            addressLine1: "Marktweg 1",
            city: "Köln",
            postalCode: "50667",
            countryCode: "DE",
          },
        },
      },
    },
  ],
  lineItems: [
    {
      lineItemId: "e2e-line-1",
      sku: E2E_EBAY_PRODUCT.sku,
      title: E2E_EBAY_PRODUCT.title,
      quantity: 2,
      lineItemCost: { value: "24.00", currency: "EUR" },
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

function route(
  method: string,
  path: string,
  query: URLSearchParams,
  body: unknown,
): [number, unknown] | string {
  if (method === "GET" && path === "/oauth2/authorize")
    return `${ADMIN}/api/ebay/verbinden?state=${encodeURIComponent(query.get("state") ?? "")}&code=e2e-code`;
  if (path === "/identity/v1/oauth2/token")
    return [
      200,
      {
        access_token: "e2e-access",
        expires_in: 7200,
        refresh_token: "e2e-refresh",
        refresh_token_expires_in: 47304000,
      },
    ];
  if (path === "/commerce/identity/v1/user/")
    return [200, { userId: "e2e-ebay-user", username: "e2e_laden" }];
  if (path === "/sell/account/v1/program/opt_in") return [200, {}];
  if (path === "/sell/inventory/v1/location/wawisys") {
    if (method === "POST") {
      locationExists = true;
      return [204, null];
    }
    return locationExists
      ? [200, { merchantLocationKey: "wawisys" }]
      : [404, { errors: [{ errorId: 25805 }] }];
  }
  if (path === "/sell/account/v1/fulfillment_policy")
    return [200, { fulfillmentPolicies: [{ fulfillmentPolicyId: "111", name: "E2E Versand" }] }];
  if (path === "/sell/account/v1/payment_policy")
    return [200, { paymentPolicies: [{ paymentPolicyId: "222", name: "E2E Zahlung" }] }];
  if (path === "/sell/account/v1/return_policy")
    return [200, { returnPolicies: [{ returnPolicyId: "333", name: "E2E Rücknahme" }] }];
  if (path === "/commerce/taxonomy/v1/get_default_category_tree_id")
    return [200, { categoryTreeId: "77" }];
  if (path.endsWith("/get_category_suggestions"))
    return [
      200,
      {
        categorySuggestions: [
          {
            category: { categoryId: "179185", categoryName: "Kaffee" },
            categoryTreeNodeAncestors: [{ categoryName: "Lebensmittel", categoryTreeNodeLevel: 1 }],
          },
        ],
      },
    ];
  if (method === "PUT" && path.startsWith("/sell/inventory/v1/inventory_item/")) return [204, null];
  if (method === "GET" && path === "/sell/inventory/v1/offer")
    return [404, { errors: [{ errorId: 25713 }] }];
  if (method === "POST" && path === "/sell/inventory/v1/offer") {
    const sku = (body as { sku?: string } | null)?.sku ?? "";
    return [201, { offerId: sku === E2E_EBAY_PRODUCT.sku ? "e2e-offer" : `offer-${sku}` }];
  }
  // Variantengruppen und das Umstellen alter Einzelangebote
  if (method === "PUT" && path.startsWith("/sell/inventory/v1/inventory_item_group/"))
    return [204, null];
  if (path === "/sell/inventory/v1/offer/publish_by_inventory_item_group")
    return [200, { listingId: "110000000002" }];
  if (path === "/sell/inventory/v1/offer/withdraw_by_inventory_item_group") return [200, {}];
  if (method === "POST" && /^\/sell\/inventory\/v1\/offer\/old-[^/]+\/withdraw$/.test(path))
    return [200, { listingId: "110000000009" }];
  if (method === "DELETE" && path.startsWith("/sell/inventory/v1/offer/")) return [204, null];
  if (path === "/sell/inventory/v1/offer/e2e-offer/publish")
    return [200, { listingId: "110000000001" }];
  if (path === "/sell/inventory/v1/bulk_update_price_quantity")
    return [
      200,
      { responses: [{ sku: E2E_EBAY_PRODUCT.sku, offerId: "e2e-offer", statusCode: 200 }] },
    ];
  if (path === "/sell/fulfillment/v1/order")
    return [200, ordersOpen ? { orders: [order], total: 1 } : { orders: [], total: 0 }];
  if (path === `/sell/fulfillment/v1/order/${ORDER_ID}`) return [200, order];
  if (path === `/sell/fulfillment/v1/order/${ORDER_ID}/shipping_fulfillment`) return [201, null];
  return [404, { errors: [{ errorId: 1, longMessage: `Nachbau kennt ${method} ${path} nicht` }] }];
}

test.beforeEach(async ({ context }, info) => {
  test.skip(info.project.name !== "desktop", "Ein eBay-Konto, ein Testartikel – einmal reicht");
  await blockForeignHosts(context);
});

test.beforeAll(async () => {
  server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", EBAY_FAKE);
      const body = await readBody(req);
      received.push({ method: req.method ?? "GET", path: url.pathname, body });
      const answer = route(req.method ?? "GET", url.pathname, url.searchParams, body);
      if (typeof answer === "string") {
        res.writeHead(302, { location: answer }).end();
        return;
      }
      const [status, json] = answer;
      if (json === null) res.writeHead(status).end();
      else res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
    })();
  });
  await new Promise<void>((resolve) => server.listen(Number(new URL(EBAY_FAKE).port), resolve));
  await withOwner(async (sql) => {
    const [row] = await sql<{ id: string; tenant_id: string }[]>`
      select p.id, p.tenant_id from products p join tenants t on t.id = p.tenant_id
      where t.slug = 'demo' and p.slug = ${E2E_EBAY_PRODUCT.slug}`;
    if (!row) throw new Error("Testartikel fehlt – global-setup.ts");
    productId = row.id;
    for (const [slug, set] of [
      [E2E_EBAY_SHIRT.slug, (id: string) => (shirtId = id)],
      [E2E_EBAY_OLD.slug, (id: string) => (oldId = id)],
    ] as const) {
      const [other] = await sql<{ id: string }[]>`
        select id from products where tenant_id = ${row.tenant_id} and slug = ${slug}`;
      if (!other) throw new Error(`Testartikel ${slug} fehlt – global-setup.ts`);
      set(other.id);
      await sql`insert into product_images (tenant_id, product_id, base_path, widths, width, height)
        values (${row.tenant_id}, ${other.id}, ${`e2e/${slug}`}, ${[960]}, 960, 960)`;
    }
    // eBay braucht ein Bild; die Datei lädt nur eBay selbst, der Nachbau nicht
    await sql`insert into product_images (tenant_id, product_id, base_path, widths, width, height)
      values (${row.tenant_id}, ${row.id}, 'e2e/ebay-kaffee', ${[960]}, 960, 960)`;
    const [profile] = await sql<{ phone: string | null }[]>`
      select phone from company_profiles where tenant_id = ${row.tenant_id}`;
    previousPhone = profile?.phone ?? null;
    // Ohne Telefon kein Versandort bei eBay – der Test prüft erst den Hinweis
    await sql`update company_profiles set phone = null where tenant_id = ${row.tenant_id}`;
  });
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await withOwner(async (sql) => {
    await sql`update company_profiles set phone = ${previousPhone}
      where tenant_id = (select id from tenants where slug = 'demo')`;
    // Verbindung gleich trennen: sonst gleicht der Worker gegen den beendeten Nachbau ab
    await sql`delete from marketplace_connections where account_id = 'e2e-ebay-user'
      and tenant_id = (select id from tenants where slug = 'demo')`;
  });
});

test("eBay verbinden, Artikel einstellen, Bestellung holen und Versand melden", async ({
  page,
}) => {
  await page.goto("/einstellungen/marktplaetze");
  await page.getByRole("button", { name: "Mit eBay verbinden" }).click();
  await expect(page.getByText("der Versandort fehlt noch")).toBeVisible();
  await expect(page.getByText("Verbunden mit e2e_laden")).toBeVisible();

  await withOwner(
    (sql) => sql`update company_profiles set phone = '040 123456'
      where tenant_id = (select id from tenants where slug = 'demo')`,
  );
  await page.getByRole("button", { name: "Versandort einrichten" }).click();
  await expect(
    page.getByText("Versandort und Richtlinien bei eBay sind eingerichtet."),
  ).toBeVisible();
  const location = received.find(
    (r) => r.method === "POST" && r.path.endsWith("/location/wawisys"),
  );
  expect(location?.body).toMatchObject({
    phone: "040 123456",
    location: { address: { city: "Hamburg" } },
  });

  await page.getByLabel("Versand", { exact: true }).selectOption({ label: "E2E Versand" });
  await page.getByLabel("Zahlung", { exact: true }).selectOption({ label: "E2E Zahlung" });
  await page.getByLabel("Rücknahme").selectOption({ label: "E2E Rücknahme" });
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText("Gespeichert. Neue Angebote nutzen diese Richtlinien."),
  ).toBeVisible();

  // Artikel einstellen
  await page.goto(`/artikel/${productId}`);
  await page.getByRole("link", { name: "Bei eBay verkaufen" }).click();
  await page.getByLabel("eBay-Kategorie").selectOption({ label: "Lebensmittel › Kaffee" });
  await page.getByLabel("Artikelmerkmale").fill("Marke: E2E Rösterei");
  await page.getByRole("button", { name: "Bei eBay einstellen" }).click();
  await expect(page.getByText("Bei eBay eingestellt.")).toBeVisible();
  await expect(page.getByText("Aktiv bei eBay")).toBeVisible();
  const item = received.find((r) => r.method === "PUT" && r.path.includes("/inventory_item/"));
  expect(item?.body).toMatchObject({
    availability: { shipToLocationAvailability: { quantity: 5 } },
    product: { title: E2E_EBAY_PRODUCT.title, aspects: { Marke: ["E2E Rösterei"] } },
  });
  const offer = received.find((r) => r.method === "POST" && r.path === "/sell/inventory/v1/offer");
  expect(offer?.body).toMatchObject({
    categoryId: "179185",
    listingPolicies: { fulfillmentPolicyId: "111", paymentPolicyId: "222", returnPolicyId: "333" },
    pricingSummary: { price: { value: "12.00", currency: "EUR" } },
  });

  // eBay-Bestellung abholen
  ordersOpen = true;
  await page.goto("/einstellungen/marktplaetze");
  await page.getByRole("button", { name: "Jetzt abgleichen" }).first().click();
  await expect(page.getByText("Abgleich mit eBay ist gelaufen.")).toBeVisible();
  await expect(page.getByText("Beim letzten Abgleich")).toHaveCount(0);
  const imported = await withOwner(
    (sql) => sql<{ id: string; total: number; status: string }[]>`
      select id, total, status from orders where channel = 'ebay' and channel_order_id = ${ORDER_ID}`,
  );
  expect(imported).toHaveLength(1);
  expect(imported[0]).toMatchObject({ total: 2890, status: "paid" });

  await page.goto(`/bestellungen/${imported[0]!.id}`);
  await expect(page.getByText(`eBay-Bestellung ${ORDER_ID}`).first()).toBeVisible();
  await expect(page.getByText("Bei eBay bezahlt")).toBeVisible();
  // Teillieferung (L3): erst 1 von 2 – eBay bekommt diese Sendung mit ihrer Menge
  await page.getByText("Teilweise versenden", { exact: true }).click();
  await page.getByRole("spinbutton", { name: /E2E/ }).fill("1");
  await page.locator("#partial-carrier").selectOption("dhl");
  await page.locator("#partial-tracking").fill("00340434161094042550");
  await page.getByRole("button", { name: "Diese Mengen versenden" }).click();
  // Danach ist nur noch ein Stück offen – das Formular verschwindet, die Sendung steht da
  await expect(
    page.locator("#sendungen").getByText("Teillieferung 1", { exact: true }),
  ).toBeVisible();
  await page.goto("/einstellungen/marktplaetze");
  await page.getByRole("button", { name: "Jetzt abgleichen" }).first().click();
  await expect(page.getByText("Abgleich mit eBay ist gelaufen.")).toBeVisible();
  const partial = received.filter((r) => r.path.endsWith("/shipping_fulfillment"));
  expect(partial).toHaveLength(1);
  expect(partial[0]!.body).toMatchObject({
    lineItems: [{ lineItemId: "e2e-line-1", quantity: 1 }],
    shippingCarrierCode: "DHL",
    trackingNumber: "00340434161094042550",
  });

  // Der Rest als letzte Sendung
  await page.goto(`/bestellungen/${imported[0]!.id}`);
  await page.locator("#carrier").selectOption("dhl");
  await page.locator("#trackingNumber").fill("00340434161094042557");
  await page.getByRole("button", { name: "Als versendet markieren" }).click();
  await expect(
    page.getByRole("button", { name: "Sendungsnummer speichern" }).first(),
  ).toBeVisible();

  // Nächster Abgleich: letzte Sendung und neuer Bestand (5 − 2) zu eBay
  await page.goto("/einstellungen/marktplaetze");
  await page.getByRole("button", { name: "Jetzt abgleichen" }).first().click();
  await expect(page.getByText("Abgleich mit eBay ist gelaufen.")).toBeVisible();
  const shipped = received.filter((r) => r.path.endsWith("/shipping_fulfillment")).at(-1);
  expect(shipped?.body).toMatchObject({
    lineItems: [{ lineItemId: "e2e-line-1", quantity: 1 }],
    shippingCarrierCode: "DHL",
    trackingNumber: "00340434161094042557",
  });
  const stock = received.filter((r) => r.path.endsWith("/bulk_update_price_quantity")).at(-1);
  expect(stock?.body).toMatchObject({
    requests: [{ sku: E2E_EBAY_PRODUCT.sku, shipToLocationAvailability: { quantity: 3 } }],
  });
  expect(received.filter((r) => r.path.endsWith("/shipping_fulfillment"))).toHaveLength(2);

  // Befristeter Rabatt (N12): eingeschaltet geht 9,60 € statt 12,00 € zu eBay, danach wieder 12,00 €
  await withOwner(
    (sql) => sql`with s as (
        insert into product_sales (tenant_id, product_id, percent, starts_at, ends_at, ends_on)
        select tenant_id, id, 20, now(), now() + interval '2 days', current_date + 1
        from products where id = ${productId} returning id, tenant_id, product_id)
      insert into product_sale_prices (tenant_id, sale_id, variant_id, price, reference)
      select s.tenant_id, s.id, v.id, 960, 1200 from s join variants v on v.product_id = s.product_id`,
  );
  const sync = async () => {
    await page.getByRole("button", { name: "Jetzt abgleichen" }).first().click();
    await expect(page.getByText("Abgleich mit eBay ist gelaufen.")).toBeVisible();
  };
  const lastPrice = () =>
    JSON.stringify(
      received.filter((r) => r.path.endsWith("/bulk_update_price_quantity")).at(-1)?.body,
    );
  await page.getByLabel("Befristete Rabatte auch zu eBay übertragen").check();
  await page.getByRole("button", { name: "Für eBay übernehmen" }).click();
  await expect(
    page.getByText("Laufende Rabatte gehen mit dem nächsten Abgleich mit."),
  ).toBeVisible();
  await expect(page.getByLabel("Befristete Rabatte auch zu eBay übertragen")).toBeChecked();
  await sync();
  await expect.poll(lastPrice).toContain('"9.60"');
  await withOwner(
    (sql) => sql`update product_sales set ended_at = now(), end_reason = 'manual'
      where product_id = ${productId} and ended_at is null`,
  );
  await page.goto("/einstellungen/marktplaetze");
  await sync();
  await expect.poll(lastPrice).toContain('"12.00"');
});

test("Artikel mit Größen als eine Variantengruppe einstellen", async ({ page }) => {
  await page.goto(`/artikel/${shirtId}/ebay`);
  await expect(page.getByRole("heading", { name: "Ein Angebot mit Auswahl" })).toBeVisible();
  await page.getByLabel("eBay-Kategorie").selectOption({ label: "Lebensmittel › Kaffee" });
  await page.getByLabel("Artikelmerkmale").fill("Marke: E2E Nord");
  await page.getByRole("checkbox", { name: /^L / }).uncheck();
  await page.getByLabel("Preis bei eBay für M").fill("21,00");
  await page.getByRole("button", { name: "Bei eBay einstellen" }).click();
  await expect(page.getByText("Als Variantengruppe bei eBay eingestellt.")).toBeVisible();
  await expect(page.getByText("Aktiv bei eBay")).toBeVisible();

  const group = received.find(
    (r) => r.method === "PUT" && r.path === `/sell/inventory/v1/inventory_item_group/${shirtId}`,
  );
  expect(group?.body).toMatchObject({
    title: E2E_EBAY_SHIRT.title,
    aspects: { Marke: ["E2E Nord"] },
    variantSKUs: [`${E2E_EBAY_SHIRT.sku}-S`, `${E2E_EBAY_SHIRT.sku}-M`],
    variesBy: { specifications: [{ name: "Größe", values: ["S", "M"] }] },
  });
  const small = received.find(
    (r) => r.method === "PUT" && r.path.endsWith(`/inventory_item/${E2E_EBAY_SHIRT.sku}-S`),
  );
  expect(small?.body).toMatchObject({
    product: { aspects: { Marke: ["E2E Nord"], Größe: ["S"] } },
  });
  const medium = received.find(
    (r) =>
      r.method === "POST" &&
      r.path === "/sell/inventory/v1/offer" &&
      (r.body as { sku?: string }).sku === `${E2E_EBAY_SHIRT.sku}-M`,
  );
  expect(medium?.body).toMatchObject({ pricingSummary: { price: { value: "21.00" } } });
  expect(received.some((r) => r.path.endsWith(`/inventory_item/${E2E_EBAY_SHIRT.sku}-L`))).toBe(
    false,
  );

  // Nach dem Neuladen: S und M angehakt, L nicht; danach beenden
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /^S / })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /^L / })).not.toBeChecked();
  await page.getByRole("button", { name: "Angebot bei eBay beenden" }).click();
  await expect(page.getByText("Angebot bei eBay beendet.")).toBeVisible();
  expect(
    received.some((r) => r.path === "/sell/inventory/v1/offer/withdraw_by_inventory_item_group"),
  ).toBe(true);
});

test("Einzelangebote als Gruppe neu einstellen", async ({ page }) => {
  // Zwei Varianten laufen schon einzeln bei eBay (wie vor den Variantengruppen)
  await withOwner(
    (sql) => sql`
      insert into marketplace_listings
        (tenant_id, channel, variant_id, category_id, category_name, aspects, status, offer_id, listing_id)
      select v.tenant_id, 'ebay', v.id, '179185', 'Lebensmittel › Kaffee',
        '{"Marke":["E2E Alt"]}'::jsonb, 'active', 'old-' || v.sku, '11000000000' || v.position
      from variants v join products p on p.id = v.product_id where p.id = ${oldId}`,
  );
  await page.goto(`/artikel/${oldId}/ebay`);
  await expect(
    page.getByText("Diese Varianten laufen bei eBay noch als Einzelangebote."),
  ).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Als Gruppe neu einstellen" }).click();
  await expect(
    page.getByText("Einzelangebote beendet und als Variantengruppe neu eingestellt."),
  ).toBeVisible();
  for (const size of E2E_EBAY_OLD.sizes) {
    const offer = `old-${E2E_EBAY_OLD.sku}-${size}`;
    expect(received.some((r) => r.path === `/sell/inventory/v1/offer/${offer}/withdraw`)).toBe(
      true,
    );
    expect(
      received.some((r) => r.method === "DELETE" && r.path === `/sell/inventory/v1/offer/${offer}`),
    ).toBe(true);
  }
  const group = received.find(
    (r) => r.method === "PUT" && r.path === `/sell/inventory/v1/inventory_item_group/${oldId}`,
  );
  expect(group?.body).toMatchObject({
    aspects: { Marke: ["E2E Alt"] },
    variantSKUs: [`${E2E_EBAY_OLD.sku}-S`, `${E2E_EBAY_OLD.sku}-M`],
  });
  await expect(page.getByRole("heading", { name: "Ein Angebot mit Auswahl" })).toBeVisible();
  await expect(page.getByText("Aktiv bei eBay")).toBeVisible();
});
