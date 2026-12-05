import { env } from "./env";

/*
 * DHL direkt (Sprint P1b): Parcel DE Shipping v2 der Deutschen Post / DHL für Geschäftskunden.
 * Anmeldung per OAuth (Systembenutzer des Geschäftskundenportals + App-Schlüssel von wawisys aus
 * developer.dhl.com); Basic Auth will DHL künftig abschalten. Testmodus = DHL-Sandbox mit den
 * öffentlichen Test-Zugangsdaten von DHL – dort wird nichts berechnet.
 */

export class DhlError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

/** Produkte, die wawisys anbietet (Len, 04.11.), mit Verfahren (Stellen 11–12 der Abrechnungsnr.) */
export const DHL_PRODUCTS = {
  V01PAK: { label: "DHL Paket", procedure: "01", domestic: true, maxGrams: 31_500 },
  V62KP: { label: "DHL Kleinpaket", procedure: "62", domestic: true, maxGrams: 1_000 },
  V53WPAK: {
    label: "DHL Paket International",
    procedure: "53",
    domestic: false,
    maxGrams: 31_500,
  },
} as const;

export type DhlProduct = keyof typeof DHL_PRODUCTS;
export const DHL_PRODUCT_CODES = Object.keys(DHL_PRODUCTS) as DhlProduct[];

/** Versandart je Zone: Präfix trennt DHL direkt von Sendclouds Codes („dhl:paket“) */
export const DHL_OPTION_PREFIX = "dhl-direct:";

export function dhlOptionCode(product: DhlProduct): string {
  return `${DHL_OPTION_PREFIX}${product}`;
}

export function dhlProductOf(code: string | null | undefined): DhlProduct | null {
  if (!code?.startsWith(DHL_OPTION_PREFIX)) return null;
  const product = code.slice(DHL_OPTION_PREFIX.length);
  return product in DHL_PRODUCTS ? (product as DhlProduct) : null;
}

/** Produkte für ein Lieferland: Paket und Kleinpaket nur innerhalb Deutschlands */
export function dhlProductsFor(country: string): DhlProduct[] {
  return DHL_PRODUCT_CODES.filter((p) => DHL_PRODUCTS[p].domestic === (country === "DE"));
}

/**
 * Abrechnungsnummer prüfen: 14 Zeichen = EKP (10 Ziffern) + Verfahren (2 Ziffern, passend zum
 * Produkt) + Teilnahme (2 Zeichen, selten Buchstaben). Leer = Produkt nicht gebucht.
 */
export function checkBillingNumber(product: DhlProduct, value: string): string | null {
  const v = value.replace(/\s/g, "");
  if (!v) return null;
  if (!/^\d{12}[0-9A-Za-z]{2}$/.test(v))
    return `${DHL_PRODUCTS[product].label}: Die Abrechnungsnummer hat 14 Zeichen (EKP, Verfahren, Teilnahme).`;
  if (v.slice(10, 12) !== DHL_PRODUCTS[product].procedure)
    return `${DHL_PRODUCTS[product].label}: Stellen 11–12 müssen ${DHL_PRODUCTS[product].procedure} sein.`;
  return null;
}

/** Öffentliche Test-Zugangsdaten der DHL-Sandbox (developer.dhl.com) – kein Geheimnis */
export const DHL_SANDBOX = {
  username: "user-valid",
  password: "SandboxPasswort2023!",
  billingNumber: (product: DhlProduct) => `3333333333${DHL_PRODUCTS[product].procedure}01`,
};

/** „Hauptstr. 12a“ → Straße „Hauptstr.“ und Hausnummer „12a“; ohne Nummer bleibt alles Straße */
export function splitStreet(street: string): { street: string; houseNumber: string } {
  const m = /^(.*?)[\s,]+(\d+\s*[a-zA-Z]?(?:\s*[-/]\s*\d+\s*[a-zA-Z]?)?)$/.exec(street.trim());
  return m
    ? { street: m[1]!.trim(), houseNumber: m[2]!.replace(/\s+/g, "") }
    : { street: street.trim(), houseNumber: "" };
}

/** ISO-3166 alpha-2 → alpha-3, wie DHL es verlangt (Länder aus SHIPPING_COUNTRIES) */
const ALPHA3: Record<string, string> = {
  DE: "DEU",
  AT: "AUT",
  CH: "CHE",
  LI: "LIE",
  LU: "LUX",
  NL: "NLD",
  BE: "BEL",
  FR: "FRA",
  IT: "ITA",
  ES: "ESP",
  PT: "PRT",
  DK: "DNK",
  SE: "SWE",
  FI: "FIN",
  PL: "POL",
  CZ: "CZE",
  SK: "SVK",
  SI: "SVN",
  HU: "HUN",
  IE: "IRL",
};

export function alpha3(country: string): string {
  const code = ALPHA3[country.toUpperCase()];
  if (!code) throw new DhlError(`Land ${country} wird für DHL noch nicht unterstützt.`);
  return code;
}

export interface DhlAddress {
  name: string;
  company?: string | undefined;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  country: string;
  email?: string | null | undefined;
  phone?: string | null | undefined;
}

export interface DhlShipmentInput {
  product: DhlProduct;
  billingNumber: string;
  /** Erscheint auf dem Etikett; für die Suche bei DHL mindestens 8 Zeichen („Bestellung 1042“) */
  refNo: string;
  shipper: DhlAddress;
  consignee: DhlAddress;
  weightGrams: number;
}

export interface DhlCreated {
  shipmentNo: string;
  /** Etikett als PDF (base64 aus der Antwort) */
  pdf: Buffer | null;
}

function address(a: DhlAddress) {
  return {
    name1: a.company || a.name,
    ...(a.company ? { name2: a.name } : {}),
    addressStreet: a.street,
    ...(a.houseNumber ? { addressHouse: a.houseNumber } : {}),
    postalCode: a.postalCode,
    city: a.city,
    country: alpha3(a.country),
    ...(a.email ? { email: a.email } : {}),
    ...(a.phone ? { phone: a.phone } : {}),
  };
}

/** Etikettformat: A4 oder 100 × 200 mm für Etikettendrucker */
export function dhlPrintFormat(format: "a4" | "a6"): string {
  return format === "a6" ? "910-300-700" : "A4";
}

interface ResponseItem {
  shipmentNo?: string;
  sstatus?: { title?: string; statusCode?: number };
  label?: { b64?: string; url?: string };
  validationMessages?: {
    property?: string;
    validationMessage?: string;
    validationState?: string;
  }[];
}

/** Erste verständliche Meldung von DHL (deutsch dank Accept-Language) */
function dhlMessage(body: unknown): string | null {
  const b = body as {
    items?: ResponseItem[];
    status?: { title?: string; detail?: string };
    detail?: string;
    title?: string;
  };
  const item = b?.items?.find((i) =>
    i.validationMessages?.some((m) => m.validationState === "Error"),
  );
  const msg = item?.validationMessages?.find((m) => m.validationState === "Error");
  if (msg?.validationMessage) return msg.validationMessage;
  return b?.status?.detail ?? b?.detail ?? b?.status?.title ?? b?.title ?? null;
}

const TIMEOUT_MS = 30_000;
const tokens = new Map<string, { token: string; until: number }>();

export class DhlClient {
  private readonly base: string;
  private readonly authUrl: string;

  constructor(
    private readonly login: { username: string; password: string; sandbox: boolean },
    private readonly app = { key: env.DHL_API_KEY, secret: env.DHL_API_SECRET },
  ) {
    const root = login.sandbox ? env.DHL_SANDBOX_URL : env.DHL_API_URL;
    this.base = `${root}/shipping/v2`;
    this.authUrl = `${root}/account/auth/ropc/v1/token`;
  }

  private async token(): Promise<string> {
    if (!this.app.key || !this.app.secret)
      throw new DhlError("DHL ist für wawisys noch nicht freigeschaltet (App-Schlüssel fehlt).");
    const cacheKey = `${this.authUrl}|${this.login.username}`;
    const cached = tokens.get(cacheKey);
    if (cached && cached.until > Date.now()) return cached.token;
    let res: Response;
    try {
      res = await fetch(this.authUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: new URLSearchParams({
          grant_type: "password",
          username: this.login.username,
          password: this.login.password,
          client_id: this.app.key,
          client_secret: this.app.secret,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new DhlError("DHL ist gerade nicht erreichbar. Bitte später noch einmal.");
    }
    const json = (await res.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
    } | null;
    if (!res.ok || !json?.access_token)
      throw new DhlError(
        "DHL lehnt die Anmeldung ab. Bitte Systembenutzer und Passwort aus dem Geschäftskundenportal prüfen.",
        res.status,
      );
    // Eine Minute vor Ablauf neu holen
    tokens.set(cacheKey, {
      token: json.access_token,
      until: Date.now() + Math.max(60, (json.expires_in ?? 1800) - 60) * 1000,
    });
    return json.access_token;
  }

  private async call(method: "GET" | "POST" | "DELETE", path: string, body?: unknown) {
    const token = await this.token();
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Accept-Language": "de-DE",
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new DhlError("DHL ist gerade nicht erreichbar. Bitte später noch einmal.");
    }
    const json = (await res.json().catch(() => null)) as { items?: ResponseItem[] } | null;
    if (!res.ok)
      throw new DhlError(`DHL meldet: ${dhlMessage(json) ?? `Fehler ${res.status}`}`, res.status);
    return json;
  }

  private shipment(input: DhlShipmentInput) {
    return {
      product: input.product,
      billingNumber: input.billingNumber,
      refNo: input.refNo.slice(0, 35),
      shipper: address(input.shipper),
      consignee: address(input.consignee),
      details: { weight: { uom: "g", value: input.weightGrams } },
    };
  }

  /** Nur prüfen (validate=true) – legt nichts an, berechnet nichts */
  async validate(input: DhlShipmentInput): Promise<void> {
    await this.call("POST", "/orders?validate=true", {
      profile: "STANDARD_GRUPPENPROFIL",
      shipments: [this.shipment(input)],
    });
  }

  /** Sendung anlegen; das Etikett kommt als PDF gleich mit */
  async create(input: DhlShipmentInput, format: "a4" | "a6"): Promise<DhlCreated> {
    const query = new URLSearchParams({
      includeDocs: "include",
      docFormat: "PDF",
      printFormat: dhlPrintFormat(format),
    });
    const json = await this.call("POST", `/orders?${query}`, {
      profile: "STANDARD_GRUPPENPROFIL",
      shipments: [this.shipment(input)],
    });
    const item = json?.items?.[0];
    if (!item?.shipmentNo)
      throw new DhlError(`DHL hat kein Etikett erstellt: ${dhlMessage(json) ?? "ohne Grund"}`);
    return {
      shipmentNo: item.shipmentNo,
      pdf: item.label?.b64 ? Buffer.from(item.label.b64, "base64") : null,
    };
  }

  /** Etikett einer bestehenden Sendung erneut holen (falls das gespeicherte PDF fehlt) */
  async labelPdf(shipmentNo: string, format: "a4" | "a6"): Promise<Buffer> {
    const query = new URLSearchParams({
      shipment: shipmentNo,
      includeDocs: "include",
      docFormat: "PDF",
      printFormat: dhlPrintFormat(format),
    });
    const json = await this.call("GET", `/orders?${query}`);
    const b64 = json?.items?.[0]?.label?.b64;
    if (!b64) throw new DhlError("DHL liefert für diese Sendung kein Etikett mehr.");
    return Buffer.from(b64, "base64");
  }

  /** Stornieren – geht nur vor dem Tagesabschluss */
  async cancel(shipmentNo: string): Promise<void> {
    try {
      await this.call(
        "DELETE",
        `/orders?${new URLSearchParams({ profile: "STANDARD_GRUPPENPROFIL", shipment: shipmentNo })}`,
      );
    } catch (error) {
      if (error instanceof DhlError && (error.status === 400 || error.status === 409))
        throw new DhlError(
          "DHL kann dieses Etikett nicht mehr stornieren (nach dem Tagesabschluss).",
          error.status,
        );
      throw error;
    }
  }
}

/** Stand einer Sendung aus der Sendungsverfolgung (Shipment Tracking – Unified) */
export interface DhlTrackingStatus {
  message: string;
  at: Date;
  delivered: boolean;
}

interface TrackingResponse {
  shipments?: {
    status?: { timestamp?: string; statusCode?: string; status?: string; description?: string };
  }[];
}

/** Antwort der Sendungsverfolgung lesen; null = (noch) kein Stand */
export function parseDhlTracking(json: unknown): DhlTrackingStatus | null {
  const status = (json as TrackingResponse | null)?.shipments?.[0]?.status;
  if (!status?.timestamp) return null;
  const at = new Date(status.timestamp);
  if (Number.isNaN(at.getTime())) return null;
  const message = (status.description || status.status || "").trim();
  return {
    message: message || (status.statusCode === "delivered" ? "Zugestellt" : "Unterwegs"),
    at,
    delivered: status.statusCode === "delivered",
  };
}

/**
 * Sendungsverfolgung für eine Sendungsnummer (P1b Schritt 3). Braucht nur den App-Schlüssel von
 * wawisys, keinen Zugang der Firma. 404 = DHL kennt die Sendung noch nicht (frisch erstellt).
 */
export async function trackDhlShipment(
  trackingNumber: string,
  key = env.DHL_API_KEY,
): Promise<DhlTrackingStatus | null> {
  if (!key)
    throw new DhlError("DHL ist für wawisys noch nicht freigeschaltet (App-Schlüssel fehlt).");
  const query = new URLSearchParams({ trackingNumber, service: "parcel-de", language: "de" });
  let res: Response;
  try {
    res = await fetch(`${env.DHL_TRACKING_URL}?${query}`, {
      headers: { "DHL-API-Key": key, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new DhlError("DHL-Sendungsverfolgung ist gerade nicht erreichbar.");
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new DhlError(`DHL-Sendungsverfolgung meldet Fehler ${res.status}`, res.status);
  return parseDhlTracking(await res.json().catch(() => null));
}
