/*
 * Tracking auf wawisys.com: Kennungen aus der Umgebung zur Laufzeit (siehe tracking.ts) – so
 * bleiben die öffentlichen Images ohne Kennungen, und nur wer sie setzt (die wawisys-Cloud), zählt.
 * Ohne Abhängigkeiten, damit auch proxy.ts (CSP) sie lesen kann.
 */

export interface Tracking {
  matomo: { url: string; siteId: string; cookieDomain: string | null } | null;
  /** Google Ads, AW-… */
  adsId: string | null;
}

type Env = Partial<Record<string, string | undefined>>;

/** Cookie-Domain für Matomo, z. B. *.wawisys.com (gleiche Besucher-ID auf Website und Login) */
function cookieDomain(env: Env): string | null {
  const v = env.MATOMO_COOKIE_DOMAIN?.trim().toLowerCase() ?? "";
  return /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v) ? v : null;
}

export function trackingSettings(env: Env = process.env): Tracking {
  let matomo: Tracking["matomo"] = null;
  const siteId = env.MATOMO_SITE_ID?.trim() ?? "";
  try {
    const url = new URL(env.MATOMO_URL ?? "");
    if (url.protocol === "https:" && /^\d+$/.test(siteId)) {
      matomo = {
        url: `${url.origin}${url.pathname.replace(/\/?$/, "/")}`,
        siteId,
        cookieDomain: cookieDomain(env),
      };
    }
  } catch {
    matomo = null;
  }
  const ads = env.GOOGLE_ADS_ID?.trim().toUpperCase() ?? "";
  return { matomo, adsId: /^AW-\d+$/.test(ads) ? ads : null };
}

export const trackingActive = (t: Tracking) => Boolean(t.matomo || t.adsId);

/** Hosts für die CSP – leer, solange nichts eingeschaltet ist */
export function trackingCsp(t: Tracking): { script: string[]; connect: string[]; img: string[] } {
  const matomo = t.matomo ? [new URL(t.matomo.url).origin] : [];
  const google = t.adsId
    ? ["https://www.googletagmanager.com", "https://www.google.com", "https://*.g.doubleclick.net"]
    : [];
  return {
    script: [...matomo, ...google],
    connect: [...matomo, ...google],
    img: [...matomo, ...google],
  };
}

/*
 * Content-Security-Policy (ENTWICKLERREGELN.md Abschnitt 5), gesetzt in proxy.ts. Alles kommt vom
 * eigenen Origin, auch Schriften und Bilder. Skripte brauchen 'unsafe-inline' (Next.js schreibt die
 * RSC-Daten inline); die Policy schützt deshalb vor allem davor, dass eingeschleuster Code Daten an
 * fremde Hosts schickt (connect-src, img-src) oder Plugins und fremde <base> lädt. Tracking öffnet
 * nur die Hosts der eingeschalteten Dienste.
 */
export function contentSecurityPolicy(t: Tracking): string {
  const hosts = trackingCsp(t);
  const extra = (list: string[]) => (list.length > 0 ? ` ${list.join(" ")}` : "");
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${extra(hosts.script)}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${extra(hosts.img)}`,
    "font-src 'self' data:",
    `connect-src 'self'${extra(hosts.connect)}`,
    "object-src 'none'",
    "base-uri 'self'",
    // YouTube-Videos (Blog): erst nach Klick, ohne Cookies (youtube-nocookie.com)
    "frame-src https://www.youtube-nocookie.com",
    "frame-ancestors 'self'",
  ].join("; ");
}
