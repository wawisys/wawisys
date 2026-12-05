import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";

/*
 * Sendcloud API v3 (Versandetiketten, Sprint P1). Zugang je Händler mit Public/Secret Key
 * (HTTP Basic). Feste Adresse panel.sendcloud.sc – kein Nutzer-Ziel, darum normales fetch.
 * Fehler kommen als SendcloudError mit deutscher Meldung.
 */

export class SendcloudError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

export interface SenderAddress {
  id: string;
  label: string;
  countryCode: string;
}

export interface ShippingOption {
  code: string;
  name: string;
  carrier: string;
  /** Gewichtsgrenzen in Gramm; null = keine Angabe */
  minWeight: number | null;
  maxWeight: number | null;
}

const TIMEOUT_MS = 20_000;

/** Sendcloud gibt höchstens so viele Etiketten in einem PDF aus */
export const MAX_LABELS_PER_PDF = 20;

function grams(w: { value?: string | number; unit?: string } | null | undefined): number | null {
  if (!w || w.value === undefined) return null;
  const n = Number(w.value);
  if (!Number.isFinite(n)) return null;
  const factor = { kg: 1000, g: 1, lbs: 453.592, oz: 28.3495 }[w.unit ?? "kg"] ?? 1000;
  return Math.round(n * factor);
}

/** Erste verständliche Fehlermeldung aus einer Sendcloud-Antwort */
function errorText(body: unknown): string | null {
  const errors = (body as { errors?: { detail?: string; title?: string }[] })?.errors;
  const first = Array.isArray(errors) ? errors[0] : null;
  return first?.detail ?? first?.title ?? (body as { message?: string })?.message ?? null;
}

export class SendcloudClient {
  constructor(
    private readonly publicKey: string,
    private readonly secretKey: string,
    private readonly base = env.SENDCLOUD_API_URL,
  ) {}

  private async send(
    method: "GET" | "POST",
    path: string,
    body: unknown,
    accept: string,
  ): Promise<Response> {
    try {
      return await fetch(`${this.base}${path}`, {
        method,
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.publicKey}:${this.secretKey}`).toString("base64")}`,
          Accept: accept,
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new SendcloudError("Sendcloud ist gerade nicht erreichbar. Bitte später noch einmal.");
    }
  }

  async request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await this.send(method, path, body, "application/json");
    const json = (await res.json().catch(() => null)) as unknown;
    if (res.status === 401 || res.status === 403)
      throw new SendcloudError(
        "Sendcloud lehnt die Schlüssel ab. Bitte Public und Secret Key prüfen.",
        res.status,
      );
    if (!res.ok)
      throw new SendcloudError(
        `Sendcloud meldet: ${errorText(json) ?? `Fehler ${res.status}`}`,
        res.status,
      );
    return json as T;
  }

  /** Absenderadressen des Kontos (höchstens 100 – mehr hat kaum ein Händler) */
  async senderAddresses(): Promise<SenderAddress[]> {
    const { data } = await this.request<{
      data: {
        id: number;
        name?: string;
        company_name?: string;
        address_line_1?: string;
        house_number?: string;
        postal_code?: string;
        city?: string;
        country_code?: string;
      }[];
    }>("GET", "/addresses/sender-addresses?page_size=100");
    return (data ?? []).map((a) => ({
      id: String(a.id),
      label: [
        a.company_name || a.name,
        [a.address_line_1, a.house_number].filter(Boolean).join(" "),
        [a.postal_code, a.city].filter(Boolean).join(" "),
      ]
        .filter(Boolean)
        .join(", "),
      countryCode: a.country_code ?? "DE",
    }));
  }

  /** Versandarten des Kontos für eine Strecke und ein Gewicht */
  async shippingOptions(input: {
    fromCountry: string;
    toCountry: string;
    weightGrams: number;
  }): Promise<ShippingOption[]> {
    const { data } = await this.request<{
      data:
        | {
            code: string;
            name: string;
            carrier?: { name?: string };
            weight?: {
              min?: { value: string; unit: string };
              max?: { value: string; unit: string };
            };
          }[]
        | null;
    }>("POST", "/shipping-options", {
      from_address: { country_code: input.fromCountry },
      to_address: { country_code: input.toCountry },
      parcels: [{ weight: { value: String(input.weightGrams), unit: "g" } }],
    });
    return (data ?? [])
      .map((o) => ({
        code: o.code,
        name: o.name,
        carrier: o.carrier?.name ?? "",
        minWeight: grams(o.weight?.min),
        maxWeight: grams(o.weight?.max),
      }))
      .sort(
        (a, b) => a.carrier.localeCompare(b.carrier, "de") || a.name.localeCompare(b.name, "de"),
      );
  }

  /** Sendung anlegen und anmelden – danach gibt es Sendungsnummer und Etikett */
  async announce(input: AnnounceInput): Promise<Announced> {
    const { data } = await this.request<{
      data: {
        id: string | number;
        carrier?: { code?: string; name?: string };
        parcels?: { id: number; tracking_number?: string | null }[];
      };
    }>("POST", "/shipments/announce", {
      from_address: input.senderAddressId
        ? { sender_address_id: Number(input.senderAddressId) }
        : undefined,
      to_address: {
        name: input.to.name,
        company_name: input.to.company || undefined,
        address_line_1: input.to.street,
        address_line_2: input.to.street2 || undefined,
        postal_code: input.to.postalCode,
        city: input.to.city,
        country_code: input.to.country,
        email: input.to.email,
        phone_number: input.to.phone || undefined,
      },
      ship_with: {
        type: "shipping_option_code",
        properties: { shipping_option_code: input.optionCode },
      },
      order_number: input.orderNumber,
      total_order_price: { value: (input.totalCents / 100).toFixed(2), currency: "EUR" },
      parcels: [{ weight: { value: String(input.weightGrams), unit: "g" } }],
      label_details: { mime_type: "application/pdf", dpi: 72 },
    });
    const parcel = data?.parcels?.[0];
    if (!data?.id || !parcel) throw new SendcloudError("Sendcloud hat kein Etikett erstellt.");
    return {
      shipmentId: String(data.id),
      parcelId: String(parcel.id),
      trackingNumber: parcel.tracking_number || null,
      carrierCode: data.carrier?.code ?? "",
      carrierName: data.carrier?.name ?? "",
    };
  }

  /** Etikett als PDF in A4 oder A6 */
  async labelPdf(parcelId: string, paper: "a4" | "a6"): Promise<Buffer> {
    const res = await this.send(
      "GET",
      `/parcels/${encodeURIComponent(parcelId)}/documents/label?paper_size=${paper.toUpperCase()}`,
      undefined,
      "application/pdf",
    );
    if (!res.ok)
      throw new SendcloudError(`Etikett nicht abrufbar (Fehler ${res.status}).`, res.status);
    if (!(res.headers.get("content-type") ?? "").includes("pdf"))
      throw new SendcloudError("Sendcloud liefert dieses Etikett nicht als PDF.");
    return Buffer.from(await res.arrayBuffer());
  }

  /** Mehrere Etiketten in einem PDF (höchstens 20) */
  async labelsPdf(parcelIds: string[], paper: "a4" | "a6"): Promise<Buffer> {
    if (parcelIds.length === 0 || parcelIds.length > MAX_LABELS_PER_PDF)
      throw new SendcloudError(`Zwischen 1 und ${MAX_LABELS_PER_PDF} Etiketten auf einmal.`);
    const query = new URLSearchParams(parcelIds.map((id) => ["parcels", id]));
    query.set("paper_size", paper.toUpperCase());
    const res = await this.send(
      "GET",
      `/parcel-documents/label?${query}`,
      undefined,
      "application/pdf",
    );
    if (!res.ok)
      throw new SendcloudError(`Etiketten nicht abrufbar (Fehler ${res.status}).`, res.status);
    if (!(res.headers.get("content-type") ?? "").includes("pdf"))
      throw new SendcloudError("Sendcloud liefert diese Etiketten nicht als PDF.");
    return Buffer.from(await res.arrayBuffer());
  }

  /** Stornieren; „queued“ = Sendcloud storniert, sobald der Versanddienst zustimmt */
  async cancel(shipmentId: string): Promise<"cancelled" | "queued"> {
    try {
      const { data } = await this.request<{ data: { status: string } }>(
        "POST",
        `/shipments/${encodeURIComponent(shipmentId)}/cancel`,
      );
      return data?.status === "queued" ? "queued" : "cancelled";
    } catch (error) {
      if (error instanceof SendcloudError && error.status === 409)
        throw new SendcloudError(
          "Sendcloud kann dieses Etikett nicht mehr stornieren (schon unterwegs, zugestellt oder zu alt).",
          409,
        );
      throw error;
    }
  }
}

export interface AnnounceInput {
  senderAddressId: string | null;
  to: {
    name: string;
    company?: string | undefined;
    street: string;
    street2?: string | undefined;
    postalCode: string;
    city: string;
    country: string;
    email: string;
    phone: string | null;
  };
  orderNumber: string;
  /** Warenwert in Cent (für Versicherung und Zoll) */
  totalCents: number;
  weightGrams: number;
  optionCode: string;
}

export interface Announced {
  shipmentId: string;
  parcelId: string;
  trackingNumber: string | null;
  carrierCode: string;
  carrierName: string;
}

/** Kostenloses Test-Etikett von Sendcloud (unfrankierter Brief) – für Testbestellungen */
export const SENDCLOUD_TEST_OPTION = "sendcloud:letter";

/** Webhook-Signatur: HMAC-SHA256 über den rohen Body mit dem Secret Key, hex (Sendcloud-Signature) */
export function verifySendcloudSignature(
  body: string,
  header: string | null,
  secret: string,
): boolean {
  if (!header || !/^[0-9a-f]{64}$/i.test(header)) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(header, "hex"));
}

export interface ParcelStatusEvent {
  parcelId: string;
  statusId: number;
  message: string;
  at: Date;
}

/** Meldung „parcel_status_changed“ lesen; andere Meldungen und Unlesbares = null */
export function parseParcelStatus(json: unknown): ParcelStatusEvent | null {
  const body = json as {
    action?: string;
    timestamp?: number;
    carrier_status_change_timestamp?: number | null;
    parcel?: { id?: number | string; status?: { id?: number; message?: string } };
  };
  if (body?.action !== "parcel_status_changed") return null;
  const id = body.parcel?.id;
  const status = body.parcel?.status;
  if (id === undefined || typeof status?.id !== "number") return null;
  // Sendcloud schickt Sekunden oder Millisekunden
  const raw = body.carrier_status_change_timestamp ?? body.timestamp ?? Date.now();
  const at = new Date(raw < 1e12 ? raw * 1000 : raw);
  return {
    parcelId: String(id),
    statusId: status.id,
    message: status.message ?? "",
    at: Number.isNaN(at.getTime()) ? new Date() : at,
  };
}
