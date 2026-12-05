import { isShopBlocked } from "@wawisys/db";
import { db } from "./db";
import { targetFromKey } from "./host";

/*
 * Vom Betreiber gesperrte Firma (Sprint B): Der Shop antwortet mit 503 „vorübergehend nicht
 * erreichbar“ – Suchmaschinen behalten ihn, Kunden sehen keine Fehlerseite. Die Datenbank kennt
 * den Shop dann ohnehin nicht mehr (shop_by_slug/hostname); hier geht es nur um die Antwort.
 */

const TTL_MS = 60_000;
const MAX_ENTRIES = 5_000;
const cache = new Map<string, { blocked: boolean; until: number }>();

export async function shopBlocked(key: string, now = Date.now()): Promise<boolean> {
  const hit = cache.get(key);
  if (hit && hit.until > now) return hit.blocked;
  let blocked = false;
  try {
    const target = targetFromKey(decodeURIComponent(key));
    blocked = await isShopBlocked(
      db,
      target.type === "slug" ? { slug: target.slug } : { hostname: target.hostname },
    );
  } catch (error) {
    console.error("[sperre] nicht lesbar:", error instanceof Error ? error.message : error);
  }
  if (cache.size >= MAX_ENTRIES) cache.clear();
  cache.set(key, { blocked, until: now + TTL_MS });
  return blocked;
}

export const BLOCKED_HTML = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Vorübergehend nicht erreichbar</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;font-family:system-ui,sans-serif;padding:16px}main{max-width:28rem;text-align:center}</style>
</head><body><main><h1>Vorübergehend nicht erreichbar</h1>
<p>Dieser Shop ist gerade nicht erreichbar. Bitte versuche es später noch einmal.</p></main></body></html>`;
