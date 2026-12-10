/*
 * Editor-Modus (Phase W): Der Seiten-Editor im Admin bettet den Shop als iframe ein. Das Token der
 * Entwurfs-Vorschau kommt dafür als Parameter mit statt als Cookie – auf eigenen Domains wäre das
 * Cookie im iframe ein Drittanbieter-Cookie, das Browser sperren. Nur mit gültigem Token zeigt der
 * Shop den Entwurf; einbetten darf ihn dann nur der Admin (frame-ancestors).
 */

export const EDITOR_PARAM = "wws_editor";
/** Vom Proxy gesetzt; von außen mitgeschickte Werte löscht er */
export const EDITOR_HEADER = "x-shop-editor";
const MAX_TOKEN = 100;

export const editorToken = (raw: string | null): string | null =>
  raw && /^[A-Za-z0-9_-]+$/.test(raw) ? raw.slice(0, MAX_TOKEN) : null;

/** Origin des Admins – nur er darf den Shop im Editor-Modus einbetten */
export function adminOrigin(): string | null {
  try {
    return new URL(process.env.APP_URL ?? "http://localhost:3100").origin;
  } catch {
    return null;
  }
}

/** Nachrichten zwischen Editor (Admin) und Shop im iframe */
export type EditorMessage =
  | { type: "wws:select"; id: string }
  | { type: "wws:refresh" }
  | { type: "wws:highlight"; id: string | null };
