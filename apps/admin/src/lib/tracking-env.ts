/*
 * Tracking auf app.wawisys.com (Sprint K4, ENTSCHEIDUNGEN 41/70): nur auf Login und Registrieren,
 * nie im eingeloggten Admin. Kennungen aus der Umgebung beim Bauen – dieselben wie für
 * wawisys.com (apps/web/src/lib/tracking-env.ts), dazu das Conversion-Label der Registrierung.
 * Ohne Abhängigkeiten, damit next.config.ts (CSP) sie lesen kann. Ohne Kennungen: aus.
 */

export interface Tracking {
  matomo: { url: string; siteId: string } | null;
  /** Google Ads, AW-… */
  adsId: string | null;
  /** Conversion-Label „Registrierung abgeschlossen“ (send_to AW-…/<Label>) */
  signupLabel: string | null;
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
  const label = env.GOOGLE_ADS_SIGNUP_LABEL?.trim() ?? "";
  const adsId = /^AW-\d+$/.test(ads) ? ads : null;
  return {
    matomo,
    adsId,
    signupLabel: adsId && /^[A-Za-z0-9_-]{4,40}$/.test(label) ? label : null,
  };
}

export const trackingActive = (t: Tracking) => Boolean(t.matomo || t.adsId);

/** Seiten mit Tracking – nur öffentliche, nie der eingeloggte Admin */
export const TRACKED_PATHS = ["/login", "/registrieren", "/registrieren/:path*"];

/** Hosts für die CSP dieser Seiten – leer, solange nichts eingeschaltet ist */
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
