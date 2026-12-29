import { createHash, randomBytes } from "node:crypto";

/** Berechtigungen eines API-Schlüssels. Neue Scopes hier ergänzen – UI und Prüfung lesen sie. */
export const API_SCOPES = {
  "products:read": "Artikel lesen",
  "products:write": "Artikel anlegen und ändern",
  "stock:read": "Bestand lesen",
  "stock:write": "Bestand buchen",
  "orders:read": "Bestellungen lesen",
  "orders:write": "Bestellungen bearbeiten",
  "customers:read": "Kunden lesen",
  "customers:write": "Kunden anlegen und ändern",
  "shop:design":
    "Shop-Design entwerfen (veröffentlicht wird im Admin), SEO und häufige Fragen pflegen",
  "subscriptions:read": "Kundenabos lesen",
  "subscriptions:write": "Kundenabos pausieren, fortsetzen, Lieferung überspringen, kündigen",
  "reviews:read": "Bewertungen lesen",
  "reviews:write": "Auf Bewertungen öffentlich antworten",
} as const;

export type ApiScope = keyof typeof API_SCOPES;

export function isApiScope(value: string): value is ApiScope {
  return Object.hasOwn(API_SCOPES, value);
}

const KEY_PREFIX = "wws_";

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** Neuer Schlüssel: Klartext nur für die einmalige Anzeige, gespeichert werden Hash und Präfix. */
export function generateApiKey(): { key: string; hash: string; prefix: string } {
  const key = KEY_PREFIX + randomBytes(32).toString("base64url");
  return { key, hash: hashApiKey(key), prefix: key.slice(0, KEY_PREFIX.length + 6) };
}
