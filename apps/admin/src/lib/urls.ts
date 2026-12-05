import { env } from "./env";
import { SLUG_PLACEHOLDER } from "./slug-placeholder";

/**
 * Öffentliche Adresse eines Shops: Slug als Subdomain vor SHOPS_BASE_URL.
 * Lokal (`localhost`) stattdessen `localhost/s/<slug>` – Safari löst `*.localhost` nicht
 * auf, die Storefront nimmt im Dev-Modus beide Formen an (apps/storefront/src/lib/host.ts).
 */
export function shopUrl(slug: string, base = env.SHOPS_BASE_URL): string {
  const url = new URL(base);
  if (url.hostname === "localhost") {
    return `${url.origin}/s/${slug}`;
  }
  url.hostname = `${slug}.${url.hostname}`;
  return url.origin;
}

/** Beispieladresse ohne Protokoll, in der `SLUG_PLACEHOLDER` durch den Slug ersetzt wird. */
export function shopUrlTemplate(base?: string): string {
  return shopUrl(SLUG_PLACEHOLDER, base).replace(/^https?:\/\//, "");
}
