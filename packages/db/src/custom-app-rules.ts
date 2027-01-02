import { createHash, randomBytes } from "node:crypto";
import { API_SCOPES, type ApiScope } from "./api-keys.js";
import { WEBHOOK_EVENTS, type WebhookEvent } from "./queries/webhooks.js";

/*
 * Eigene Apps (Sprint F1): Regeln ohne Datenbank. Eine Firma (Entwickler) legt eine App an, eine
 * andere (Kunde) stimmt den Rechten zu. Zugang per OAuth-2-Code mit Client-Geheimnis; gespeichert
 * werden von Geheimnis, Code und Zugang nur SHA-256-Hashes.
 */

/** Rechte, die eine App anfordern kann: nur, was die REST-API oder ein Webhook auch nutzt */
export const APP_SCOPES = Object.fromEntries(
  Object.entries(API_SCOPES).filter(([s]) => s !== "orders:write" && s !== "shop:design"),
) as Partial<Record<ApiScope, string>>;

export function isAppScope(value: string): value is ApiScope {
  return Object.hasOwn(APP_SCOPES, value);
}

/** Mit diesen Rechten sieht eine App Kundendaten – sie muss dann von Löschungen erfahren */
const PERSONAL: readonly string[] = [
  "orders:read",
  "customers:read",
  "customers:write",
  "subscriptions:read",
  "subscriptions:write",
  "reviews:read",
  "reviews:write",
];

export function seesPersonalData(scopes: readonly string[]): boolean {
  return scopes.some((s) => PERSONAL.includes(s));
}

const EVENT_AREAS: Record<string, ApiScope> = {
  product: "products:read",
  stock: "stock:read",
  customer: "customers:read",
  order: "orders:read",
  subscription: "subscriptions:read",
  review: "reviews:read",
  question: "reviews:read",
};

/** Recht, das eine App für ein Ereignis braucht */
export function eventScope(event: WebhookEvent): ApiScope {
  return EVENT_AREAS[event.split(".")[0]!]!;
}

/** Meldungen, die jede App mit Webhook-Adresse bekommt, ohne sie zu wählen */
export const APP_EVENTS = {
  "customer.redact": "Kunde gelöscht: gespeicherte Daten dieses Kunden löschen",
  "app.uninstalled": "App entfernt: alle Daten dieser Firma löschen",
} as const;
export type AppEventType = keyof typeof APP_EVENTS;

/** Ereignisse der Installation: gewählte, soweit die Rechte reichen, dazu die Löschmeldungen */
export function installationEvents(events: readonly string[], scopes: readonly string[]): string[] {
  return [
    ...(Object.keys(WEBHOOK_EVENTS) as WebhookEvent[]).filter(
      (e) => events.includes(e) && scopes.includes(eventScope(e)),
    ),
    ...(seesPersonalData(scopes) ? ["customer.redact"] : []),
    "app.uninstalled",
  ];
}

export interface CustomAppInput {
  name: string;
  redirectUrl: string;
  privacyUrl: string | null;
  scopes: ApiScope[];
  webhookUrl: string | null;
  webhookEvents: WebhookEvent[];
  /** Seite der App in der Verwaltung (Sprint F2) */
  pageUrl: string | null;
  /** Adresse, die den Block für die Artikelseite im Shop liefert (Sprint F3) */
  blockUrl: string | null;
}

/** Meldung, wenn die Angaben nicht zusammenpassen; null = in Ordnung */
export function customAppProblem(input: CustomAppInput): string | null {
  if (input.scopes.length === 0) return "Mindestens eine Berechtigung wählen.";
  const personal = seesPersonalData(input.scopes);
  if (personal && !input.webhookUrl)
    return "Die App sieht Kundendaten. Trage eine Webhook-Adresse ein, damit sie von Löschungen erfährt.";
  if (personal && !input.privacyUrl)
    return "Die App sieht Kundendaten. Trage die Adresse der Datenschutzerklärung ein.";
  // Ein interaktiver Block überträgt nach dem Klick Daten der Shop-Besucher an den Entwickler
  if (input.blockUrl && !input.privacyUrl)
    return "Für einen Block im Shop trage die Adresse der Datenschutzerklärung ein.";
  if (input.webhookEvents.length > 0 && !input.webhookUrl)
    return "Für Ereignisse braucht die App eine Webhook-Adresse.";
  const missing = input.webhookEvents.find((e) => !input.scopes.includes(eventScope(e)));
  if (missing)
    return `Für „${WEBHOOK_EVENTS[missing]}“ braucht die App das Recht „${API_SCOPES[eventScope(missing)]}“.`;
  return null;
}

export const APP_TOKEN_PREFIX = "wwa_";
export const APP_CODE_SECONDS = 300;

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const hashAppSecret = sha256;

function secret(prefix: string): { value: string; hash: string } {
  const value = prefix + randomBytes(32).toString("base64url");
  return { value, hash: sha256(value) };
}
export const newClientId = () => `wwc_${randomBytes(18).toString("base64url")}`;
export const newClientSecret = () => secret("wwcs_");
export const newAppCode = () => secret("wwac_");
export const newAppToken = () => secret(APP_TOKEN_PREFIX);

/** PKCE (RFC 7636, nur S256): passt der Prüfwert zur Anfrage? */
export function pkceMatches(challenge: string | null, verifier: string | null): boolean {
  if (!challenge) return true;
  if (!verifier) return false;
  return createHash("sha256").update(verifier).digest("base64url") === challenge;
}
