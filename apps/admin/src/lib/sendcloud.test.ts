import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { parseParcelStatus, SendcloudClient, verifySendcloudSignature } from "./sendcloud";

/* Sendcloud API v3 gegen nachgebaute Antworten (Sprint P1). */

const client = new SendcloudClient("pub", "geheim", "https://sc.test/api/v3");

function respond(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("SendcloudClient", () => {
  it("schickt Basic-Auth und liest die Absenderadressen", async () => {
    const fetchMock = respond(200, {
      data: [
        {
          id: 42,
          company_name: "Bergkern GmbH",
          address_line_1: "Salzweg",
          house_number: "3",
          postal_code: "83435",
          city: "Bad Reichenhall",
          country_code: "DE",
        },
      ],
    });
    expect(await client.senderAddresses()).toEqual([
      { id: "42", label: "Bergkern GmbH, Salzweg 3, 83435 Bad Reichenhall", countryCode: "DE" },
    ]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://sc.test/api/v3/addresses/sender-addresses?page_size=100");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("pub:geheim").toString("base64")}`,
    );
  });

  it("Versandarten: Strecke und Gewicht in Gramm, Grenzen umgerechnet, sortiert", async () => {
    const fetchMock = respond(200, {
      data: [
        {
          code: "ups:standard",
          name: "UPS Standard",
          carrier: { name: "UPS" },
          weight: { min: { value: "0", unit: "kg" }, max: { value: "20", unit: "kg" } },
        },
        {
          code: "dhl:paket",
          name: "DHL Paket",
          carrier: { name: "DHL" },
          weight: { min: { value: "0.001", unit: "kg" }, max: { value: "31.5", unit: "kg" } },
        },
      ],
    });
    const options = await client.shippingOptions({
      fromCountry: "DE",
      toCountry: "AT",
      weightGrams: 750,
    });
    expect(options.map((o) => [o.code, o.minWeight, o.maxWeight])).toEqual([
      ["dhl:paket", 1, 31500],
      ["ups:standard", 0, 20000],
    ]);
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(body).toEqual({
      from_address: { country_code: "DE" },
      to_address: { country_code: "AT" },
      parcels: [{ weight: { value: "750", unit: "g" } }],
    });
  });

  it("übersetzt Fehler ins Deutsche", async () => {
    respond(401, { errors: [{ detail: "Invalid credentials" }] });
    await expect(client.senderAddresses()).rejects.toThrow(/Schlüssel ab/);
    respond(400, { errors: [{ detail: "to_address.country_code is invalid" }] });
    await expect(client.senderAddresses()).rejects.toMatchObject({
      message: "Sendcloud meldet: to_address.country_code is invalid",
      status: 400,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("offline"))),
    );
    await expect(client.senderAddresses()).rejects.toThrow(/nicht erreichbar/);
  });

  it("Etikett anlegen: Anschrift, Versandart, Gewicht; Antwort mit Sendungsnummer", async () => {
    const fetchMock = respond(201, {
      data: {
        id: "sh_1",
        carrier: { code: "dhl_de", name: "DHL" },
        parcels: [{ id: 383707309, tracking_number: "00340434" }],
      },
    });
    const result = await client.announce({
      senderAddressId: "77",
      to: {
        name: "Erika Mustermann",
        street: "Hauptstr. 1",
        postalCode: "10115",
        city: "Berlin",
        country: "DE",
        email: "erika@example.com",
        phone: null,
      },
      orderNumber: "1042",
      totalCents: 5250,
      weightGrams: 870,
      optionCode: "dhl:paket",
    });
    expect(result).toEqual({
      shipmentId: "sh_1",
      parcelId: "383707309",
      trackingNumber: "00340434",
      carrierCode: "dhl_de",
      carrierName: "DHL",
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://sc.test/api/v3/shipments/announce");
    expect(JSON.parse(init.body as string)).toMatchObject({
      from_address: { sender_address_id: 77 },
      to_address: { name: "Erika Mustermann", address_line_1: "Hauptstr. 1", country_code: "DE" },
      ship_with: {
        type: "shipping_option_code",
        properties: { shipping_option_code: "dhl:paket" },
      },
      order_number: "1042",
      total_order_price: { value: "52.50", currency: "EUR" },
      parcels: [{ weight: { value: "870", unit: "g" } }],
    });
  });

  it("PDF in A6, Storno und „nicht mehr stornierbar“", async () => {
    const pdf = vi.fn(
      async () =>
        new Response(Buffer.from("%PDF-1.4"), {
          status: 200,
          headers: { "content-type": "application/pdf" },
        }),
    );
    vi.stubGlobal("fetch", pdf);
    expect((await client.labelPdf("383707309", "a6")).toString()).toBe("%PDF-1.4");
    expect((pdf.mock.calls[0] as unknown as [string])[0]).toBe(
      "https://sc.test/api/v3/parcels/383707309/documents/label?paper_size=A6",
    );
    respond(202, { data: { status: "queued" } });
    expect(await client.cancel("sh_1")).toBe("queued");
    respond(409, { errors: [{ detail: "already delivered" }] });
    await expect(client.cancel("sh_1")).rejects.toThrow(/nicht mehr stornieren/);
  });

  it("Sammel-PDF: Pakete als wiederholter Parameter, höchstens 20", async () => {
    const pdf = vi.fn(
      async () =>
        new Response(Buffer.from("%PDF"), {
          status: 200,
          headers: { "content-type": "application/pdf" },
        }),
    );
    vi.stubGlobal("fetch", pdf);
    await client.labelsPdf(["1", "2"], "a4");
    expect((pdf.mock.calls[0] as unknown as [string])[0]).toBe(
      "https://sc.test/api/v3/parcel-documents/label?parcels=1&parcels=2&paper_size=A4",
    );
    await expect(
      client.labelsPdf(
        Array.from({ length: 21 }, (_, i) => String(i)),
        "a4",
      ),
    ).rejects.toThrow(/20/);
  });
});

describe("Sendcloud-Webhook", () => {
  const body = JSON.stringify({
    action: "parcel_status_changed",
    timestamp: 1762200000,
    parcel: {
      id: 383707309,
      tracking_number: "00340434",
      status: { id: 11, message: "Delivered" },
    },
  });
  const sign = (b: string, secret = "geheim") =>
    createHmac("sha256", secret).update(b).digest("hex");

  it("prüft die Signatur mit dem Secret Key", () => {
    expect(verifySendcloudSignature(body, sign(body), "geheim")).toBe(true);
    expect(verifySendcloudSignature(body, sign(body, "anders"), "geheim")).toBe(false);
    expect(verifySendcloudSignature(body + " ", sign(body), "geheim")).toBe(false);
    expect(verifySendcloudSignature(body, null, "geheim")).toBe(false);
    expect(verifySendcloudSignature(body, "kein-hex", "geheim")).toBe(false);
  });

  it("liest den Status; Sekunden und Millisekunden; andere Meldungen = null", () => {
    expect(parseParcelStatus(JSON.parse(body))).toEqual({
      parcelId: "383707309",
      statusId: 11,
      message: "Delivered",
      at: new Date(1762200000 * 1000),
    });
    expect(
      parseParcelStatus({
        action: "parcel_status_changed",
        timestamp: 1762200000123,
        parcel: { id: 1, status: { id: 3, message: "En route" } },
      })?.at,
    ).toEqual(new Date(1762200000123));
    expect(parseParcelStatus({ action: "integration_updated" })).toBeNull();
    expect(parseParcelStatus({ action: "parcel_status_changed", parcel: {} })).toBeNull();
  });
});
