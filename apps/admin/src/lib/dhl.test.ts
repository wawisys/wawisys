import { afterEach, describe, expect, it, vi } from "vitest";
import {
  alpha3,
  checkBillingNumber,
  DhlClient,
  dhlOptionCode,
  dhlProductOf,
  dhlProductsFor,
  parseDhlTracking,
  splitStreet,
  trackDhlShipment,
} from "./dhl";

/* DHL direkt (P1b): Regeln und Client gegen nachgebaute Antworten. */

describe("DHL-Regeln", () => {
  it("Abrechnungsnummer: 14 Zeichen, Verfahren passend zum Produkt", () => {
    expect(checkBillingNumber("V01PAK", "33333333330101")).toBeNull();
    expect(checkBillingNumber("V01PAK", "3333 3333 3301 01")).toBeNull();
    expect(checkBillingNumber("V62KP", "333333333362AB")).toBeNull();
    expect(checkBillingNumber("V01PAK", "")).toBeNull();
    expect(checkBillingNumber("V01PAK", "3333333333")).toMatch(/14 Zeichen/);
    expect(checkBillingNumber("V53WPAK", "33333333330101")).toMatch(/53/);
  });

  it("Produkte je Land, Codes je Zone", () => {
    expect(dhlProductsFor("DE")).toEqual(["V01PAK", "V62KP"]);
    expect(dhlProductsFor("AT")).toEqual(["V53WPAK"]);
    expect(dhlProductOf(dhlOptionCode("V62KP"))).toBe("V62KP");
    expect(dhlProductOf("dhl:paket")).toBeNull();
    expect(dhlProductOf("dhl-direct:V99XX")).toBeNull();
  });

  it("Straße und Hausnummer, Ländercodes", () => {
    expect(splitStreet("Hauptstr. 12a")).toEqual({ street: "Hauptstr.", houseNumber: "12a" });
    expect(splitStreet("Am Markt 3 - 5")).toEqual({ street: "Am Markt", houseNumber: "3-5" });
    expect(splitStreet("Straße des 17. Juni 100")).toEqual({
      street: "Straße des 17. Juni",
      houseNumber: "100",
    });
    expect(splitStreet("Schlossallee")).toEqual({ street: "Schlossallee", houseNumber: "" });
    expect(alpha3("de")).toBe("DEU");
    expect(() => alpha3("US")).toThrow(/nicht unterstützt/);
  });
});

describe("DhlClient", () => {
  afterEach(() => vi.unstubAllGlobals());
  const shipment = {
    product: "V01PAK" as const,
    billingNumber: "33333333330101",
    refNo: "Bestellung 1042",
    shipper: {
      name: "Bergkern GmbH",
      street: "Salzweg",
      houseNumber: "3",
      postalCode: "83435",
      city: "Bad Reichenhall",
      country: "DE",
    },
    consignee: {
      name: "Erika Mustermann",
      street: "Hauptstr.",
      houseNumber: "1",
      postalCode: "10115",
      city: "Berlin",
      country: "DE",
      email: "erika@example.com",
    },
    weightGrams: 870,
  };

  function server(order: (url: string, init: RequestInit) => Response) {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push([url, init]);
        if (url.endsWith("/token"))
          return new Response(JSON.stringify({ access_token: "tok", expires_in: 1800 }), {
            status: 200,
          });
        return order(url, init);
      }),
    );
    return calls;
  }

  it("meldet sich per OAuth an und schickt die Sendung im DHL-Format", async () => {
    const calls = server(
      () =>
        new Response(
          JSON.stringify({
            items: [
              {
                shipmentNo: "00340434161094042557",
                label: { b64: Buffer.from("%PDF").toString("base64") },
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const client = new DhlClient(
      { username: "gkp-user", password: "pw", sandbox: true },
      { key: "app-key", secret: "app-secret" },
    );
    const created = await client.create(shipment, "a6");
    expect(created.shipmentNo).toBe("00340434161094042557");
    expect(created.pdf?.toString()).toBe("%PDF");
    const [tokenUrl, tokenInit] = calls[0]!;
    expect(tokenUrl).toBe("https://api-sandbox.dhl.com/parcel/de/account/auth/ropc/v1/token");
    expect(String(tokenInit.body)).toContain("client_id=app-key");
    const [url, init] = calls[1]!;
    expect(url).toContain("https://api-sandbox.dhl.com/parcel/de/shipping/v2/orders?");
    expect(url).toContain("printFormat=910-300-700");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body as string)).toEqual({
      profile: "STANDARD_GRUPPENPROFIL",
      shipments: [
        {
          product: "V01PAK",
          billingNumber: "33333333330101",
          refNo: "Bestellung 1042",
          shipper: {
            name1: "Bergkern GmbH",
            addressStreet: "Salzweg",
            addressHouse: "3",
            postalCode: "83435",
            city: "Bad Reichenhall",
            country: "DEU",
          },
          consignee: {
            name1: "Erika Mustermann",
            addressStreet: "Hauptstr.",
            addressHouse: "1",
            postalCode: "10115",
            city: "Berlin",
            country: "DEU",
            email: "erika@example.com",
          },
          details: { weight: { uom: "g", value: 870 } },
        },
      ],
    });
  });

  it("übersetzt Anmelde- und Prüffehler, Storno nach Tagesabschluss", async () => {
    const app = { key: "k", secret: "s" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 401 })),
    );
    await expect(
      new DhlClient({ username: "falsch", password: "x", sandbox: false }, app).validate(shipment),
    ).rejects.toThrow(/Systembenutzer und Passwort/);
    server(
      () =>
        new Response(
          JSON.stringify({
            items: [
              {
                validationMessages: [
                  {
                    property: "consignee.postalCode",
                    validationMessage: "Die Postleitzahl ist ungültig.",
                    validationState: "Error",
                  },
                ],
              },
            ],
          }),
          { status: 400 },
        ),
    );
    const client = new DhlClient({ username: "u2", password: "x", sandbox: false }, app);
    await expect(client.validate(shipment)).rejects.toThrow(
      "DHL meldet: Die Postleitzahl ist ungültig.",
    );
    await expect(client.cancel("123")).rejects.toThrow(/Tagesabschluss/);
    await expect(
      new DhlClient(
        { username: "u", password: "x", sandbox: false },
        { key: undefined, secret: undefined },
      ).validate(shipment),
    ).rejects.toThrow(/App-Schlüssel fehlt/);
  });

  it("holt ein Etikett nach (GET /orders mit Sendungsnummer)", async () => {
    const calls = server(
      () =>
        new Response(
          JSON.stringify({
            items: [{ label: { b64: Buffer.from("%PDF-nach").toString("base64") } }],
          }),
          { status: 200 },
        ),
    );
    const client = new DhlClient(
      { username: "u3", password: "x", sandbox: false },
      { key: "k", secret: "s" },
    );
    expect((await client.labelPdf("00340434", "a4")).toString()).toBe("%PDF-nach");
    const [url, init] = calls[1]!;
    expect(init.method).toBe("GET");
    expect(url).toContain("https://api-eu.dhl.com/parcel/de/shipping/v2/orders?shipment=00340434");
    expect(url).toContain("printFormat=A4");
  });
});

describe("DHL-Sendungsverfolgung", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("liest Stand, Zeitpunkt und Zustellung", () => {
    expect(
      parseDhlTracking({
        shipments: [
          {
            status: {
              timestamp: "2026-11-05T10:12:00+01:00",
              statusCode: "delivered",
              status: "DELIVERED",
              description: "Die Sendung wurde erfolgreich zugestellt.",
            },
          },
        ],
      }),
    ).toEqual({
      message: "Die Sendung wurde erfolgreich zugestellt.",
      at: new Date("2026-11-05T09:12:00Z"),
      delivered: true,
    });
    expect(
      parseDhlTracking({
        shipments: [{ status: { timestamp: "2026-11-05T08:00:00Z", statusCode: "transit" } }],
      }),
    ).toMatchObject({ message: "Unterwegs", delivered: false });
    expect(parseDhlTracking({ shipments: [] })).toBeNull();
    expect(parseDhlTracking(null)).toBeNull();
  });

  it("fragt mit dem App-Schlüssel ab; unbekannte Sendung = kein Stand", async () => {
    const fetch = vi.fn(async (url: string, _init: RequestInit) =>
      url.includes("unbekannt")
        ? new Response("{}", { status: 404 })
        : new Response(
            JSON.stringify({
              shipments: [{ status: { timestamp: "2026-11-05T08:00:00Z", statusCode: "transit" } }],
            }),
            { status: 200 },
          ),
    );
    vi.stubGlobal("fetch", fetch);
    expect(await trackDhlShipment("00340434", "app-key")).toMatchObject({ delivered: false });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toContain("trackingNumber=00340434");
    expect(url).toContain("service=parcel-de");
    expect((init.headers as Record<string, string>)["DHL-API-Key"]).toBe("app-key");
    expect(await trackDhlShipment("unbekannt", "app-key")).toBeNull();
    await expect(trackDhlShipment("x", undefined)).rejects.toThrow(/App-Schlüssel/);
  });
});
