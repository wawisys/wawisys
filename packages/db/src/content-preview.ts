import { open, seal, type SecretKeys } from "./secret-box.js";

/*
 * Vorschau von Artikeln, Seiten und Beiträgen, die noch nicht veröffentlicht oder aktiv sind
 * (Len, 13.12.): Der Admin erzeugt einen verschlüsselten Schlüssel je Shop, der Shop prüft ihn mit
 * denselben ENCRYPTION_KEYS und zeigt dann für diesen Browser auch Entwürfe. Ohne Datenbank: das
 * Ablaufdatum steckt im Schlüssel, der Kontext bindet ihn an den Shop.
 */

export const CONTENT_PREVIEW_MINUTES = 120;

const context = (shopId: string) => `content_preview:${shopId}`;

export function sealContentPreview(shopId: string, keys: SecretKeys, now = new Date()): string {
  const expires = now.getTime() + CONTENT_PREVIEW_MINUTES * 60_000;
  return seal(JSON.stringify({ exp: expires }), keys, context(shopId));
}

/** Gilt der Schlüssel für diesen Shop und ist er nicht abgelaufen? */
export function contentPreviewValid(
  token: string,
  shopId: string,
  keys: SecretKeys,
  now = new Date(),
): boolean {
  if (!token || token.length > 400) return false;
  try {
    const { exp } = JSON.parse(open(token, keys, context(shopId))) as { exp?: unknown };
    return typeof exp === "number" && exp > now.getTime();
  } catch {
    return false;
  }
}
