import { parseConsentConfig, serviceHosts, type ServiceHosts } from "@wawisys/consent";
import {
  activeChatgptAdsSettings,
  activeConsentSettings,
  findShopByHostname,
  findShopBySlug,
  shopBlockOrigins,
  withTenant,
} from "@wawisys/db";
import { db } from "./db";
import { targetFromKey } from "./host";

/*
 * Content-Security-Policy je Shop (Sprint K1; ENTWICKLERREGELN.md Abschnitt 5). Alles kommt vom
 * eigenen Origin, auch Schriften und Bilder. Skripte brauchen 'unsafe-inline' (Next.js schreibt
 * die RSC-Daten inline); die Policy schützt deshalb vor allem davor, dass eingeschleuster Code
 * Daten an fremde Hosts schickt (connect-src, img-src) oder Plugins und fremde <base> lädt.
 *
 * Fremde Hosts öffnet sie nur für die Dienste, die dieser Shop im Cookie-Banner eingetragen hat
 * (Google, Meta, Matomo, TikTok, Pinterest – ENTSCHEIDUNGEN 40, 67) und für den OpenAI-Pixel der
 * App „ChatGPT Ads“ (66). Geladen werden die Dienste trotzdem erst nach Einwilligung. Gesetzt
 * im Proxy; das Ergebnis je Shop bleibt eine Minute im Speicher.
 */

const OPENAI: ServiceHosts = {
  script: ["https://bzrcdn.openai.com"],
  connect: ["https://bzr.openai.com", "https://bzrcdn.openai.com"],
  img: ["https://bzr.openai.com"],
  frame: [],
};

const EMPTY: ServiceHosts = { script: [], connect: [], img: [], frame: [] };

/** frameAncestor: zusätzlich erlaubter Einbetter (nur der Admin im Editor-Modus, Phase W) */
export function buildCsp(extra: ServiceHosts = EMPTY, frameAncestor: string | null = null): string {
  const list = (hosts: string[]) => (hosts.length > 0 ? ` ${[...new Set(hosts)].join(" ")}` : "");
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval': Texterkennung und Barcode-Leser der Kamera-Suche (WebAssembly, Sprint Q9)
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${list(extra.script)}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${list(extra.img)}`,
    "font-src 'self' data:",
    `connect-src 'self'${list(extra.connect)}`,
    // Zwei-Klick-Einbettungen (U3): erst nach Klick des Besuchers, nur diese Hosts
    `frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com https://www.google.com${list(extra.frame)}`,
    "object-src 'none'",
    "base-uri 'self'",
    `frame-ancestors 'self'${frameAncestor ? ` ${frameAncestor}` : ""}`,
  ].join("; ");
}

function merge(a: ServiceHosts, b: ServiceHosts): ServiceHosts {
  return {
    script: [...a.script, ...b.script],
    connect: [...a.connect, ...b.connect],
    img: [...a.img, ...b.img],
    frame: [...a.frame, ...b.frame],
  };
}

/** Hosts der aktiven Dienste (nur mit Banner) und der Shop-Blöcke von Apps (F3) */
async function shopHosts(key: string): Promise<ServiceHosts> {
  const target = targetFromKey(decodeURIComponent(key));
  const shop =
    target.type === "slug"
      ? await findShopBySlug(db, target.slug)
      : await findShopByHostname(db, target.hostname);
  if (!shop) return EMPTY;
  return withTenant(db, shop.tenantId, async (tx) => {
    // Interaktive Blöcke von Apps (F3): laden erst nach dem Klick des Besuchers
    const apps: ServiceHosts = { ...EMPTY, frame: await shopBlockOrigins(tx) };
    const raw = await activeConsentSettings(tx);
    if (!raw) return apps;
    const consent = parseConsentConfig(raw);
    if (!consent.enabled) return apps;
    let hosts = merge(apps, serviceHosts(consent));
    // OpenAI-Pixel: nur mit Banner und einer Kategorie, die eine Einwilligung braucht (front.ts)
    const ads = await activeChatgptAdsSettings(tx);
    const category = consent.categories.find((c) => c.key === ads?.consentCategory);
    if (ads?.conversionsEnabled && ads.pixelId && category && !category.required)
      hosts = merge(hosts, OPENAI);
    return hosts;
  });
}

const TTL_MS = 60_000;
const MAX_ENTRIES = 5_000;
const cache = new Map<string, { csp: string; until: number }>();

/** CSP für den Shop zum Schlüssel des Proxys – bei Fehlern die strenge Policy ohne fremde Hosts */
export async function shopCsp(
  key: string,
  frameAncestor: string | null = null,
  now = Date.now(),
): Promise<string> {
  const cacheKey = `${key} ${frameAncestor ?? ""}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.until > now) return hit.csp;
  let csp: string;
  try {
    csp = buildCsp(await shopHosts(key), frameAncestor);
  } catch (error) {
    console.error("[csp] Dienste nicht lesbar:", error instanceof Error ? error.message : error);
    return buildCsp(EMPTY, frameAncestor);
  }
  if (cache.size >= MAX_ENTRIES) cache.clear();
  cache.set(cacheKey, { csp, until: now + TTL_MS });
  return csp;
}
