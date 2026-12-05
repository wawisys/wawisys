/*
 * Tracking auf wawisys.com: Kennungen aus der Umgebung beim Bauen (siehe tracking.ts). Ohne
 * Abhängigkeiten, damit auch next.config.ts (CSP) sie lesen kann.
 */

export interface Tracking {
  matomo: { url: string; siteId: string } | null;
  /** Google Ads, AW-… */
  adsId: string | null;
}

type Env = Partial<Record<string, string | undefined>>;

export function trackingSettings(env: Env = process.env): Tracking {
  let matomo: Tracking["matomo"] = null;
  const siteId = env.MATOMO_SITE_ID?.trim() ?? "";
  try {
    const url = new URL(env.MATOMO_URL ?? "");
    if (url.protocol === "https:" && /^\d+$/.test(siteId)) {
      matomo = { url: `${url.origin}${url.pathname.replace(/\/?$/, "/")}`, siteId };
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
