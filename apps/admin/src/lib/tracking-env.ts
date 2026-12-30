/*
 * Tracking auf app.wawisys.com (Sprint K4, ENTSCHEIDUNGEN 41/70): nur auf Login und Registrieren,
 * nie im eingeloggten Admin. Kennungen aus der Umgebung zur Laufzeit – dieselben wie für
 * wawisys.com (apps/web/src/lib/tracking-env.ts), dazu das Conversion-Label der Registrierung.
 * Ohne Abhängigkeiten, damit next.config.ts und proxy.ts (CSP) sie lesen können. Ohne Kennungen: aus.
 */

export interface Tracking {
  matomo: { url: string; siteId: string; cookieDomain: string | null } | null;
  /** Google Ads, AW-… */
  adsId: string | null;
  /** Conversion-Label „Registrierung abgeschlossen“ (send_to AW-…/<Label>) */
  signupLabel: string | null;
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
  const label = env.GOOGLE_ADS_SIGNUP_LABEL?.trim() ?? "";
  const adsId = /^AW-\d+$/.test(ads) ? ads : null;
  return {
    matomo,
    adsId,
    signupLabel: adsId && /^[A-Za-z0-9_-]{4,40}$/.test(label) ? label : null,
  };
}

export const trackingActive = (t: Tracking) => Boolean(t.matomo || t.adsId);

/** Seiten mit Tracking – nur öffentliche, nie der eingeloggte Admin (wie der Matcher in proxy.ts) */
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

/*
 * Content-Security-Policy (ENTWICKLERREGELN.md Abschnitt 5). Alles kommt vom eigenen Origin, auch
 * Schriften und Bilder. Skripte brauchen 'unsafe-inline' (Next.js schreibt die RSC-Daten inline);
 * die Policy schützt deshalb vor allem davor, dass eingeschleuster Code Daten an fremde Hosts
 * schickt (connect-src, img-src) oder Plugins und fremde <base> lädt.
 *
 * frame-src: Der Seiten-Editor (Phase W) bettet den Shop als iframe ein. Das gilt für den ganzen
 * Admin, nicht nur für /einstellungen/shop/seiten: Bei einem Klick innerhalb der App wechselt Next
 * die Seite ohne neues Dokument, es bleibt die CSP der vorigen Seite – die Vorschau blieb dann
 * leer (21.12.). Die Adressen der Shops stehen beim Bauen nicht fest (eigene Domains, selbst
 * gehostete Images), darum jede https-Adresse; Daten nach außen sperrt weiter connect-src.
 *
 * 'wasm-unsafe-eval': Der Scanner (Lager, Packen) liest Barcodes mit WebAssembly vom eigenen
 * Origin (/scanner/zxing_reader.wasm). Das erlaubt nur das Übersetzen von WebAssembly, kein eval().
 */
const SCRIPT_SRC = "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'";

export const CSP = [
  "default-src 'self'",
  "frame-src 'self' https:",
  SCRIPT_SRC,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** CSP für Login und Registrieren: die Basis plus die Hosts der eingeschalteten Dienste */
export function trackingPageCsp(t: Tracking): string {
  if (!trackingActive(t)) return CSP;
  const hosts = trackingCsp(t);
  return CSP.replace(SCRIPT_SRC, `${SCRIPT_SRC} ${hosts.script.join(" ")}`)
    .replace("img-src 'self' data: blob:", `img-src 'self' data: blob: ${hosts.img.join(" ")}`)
    .replace("connect-src 'self'", `connect-src 'self' ${hosts.connect.join(" ")}`);
}
