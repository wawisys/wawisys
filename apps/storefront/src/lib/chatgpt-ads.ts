import { clientIp, type ConversionTouch } from "@wawisys/db";
import type { Front } from "./front";

type CookieJar = { get(name: string): { value: string } | undefined };

/** Wert eines Cookies, nur druckbare Zeichen und begrenzt lang (kommt vom Browser) */
function cookieValue(jar: CookieJar, name: string): string | null {
  const value = jar.get(name)?.value?.trim();
  return value && /^[\x21-\x7e]{1,200}$/.test(value) ? value : null;
}

/**
 * Hat der Besucher beim Checkout in die Kategorie der App eingewilligt? Gelesen aus dem Cookie
 * des Cookie-Banners ({ v: Version, c: { kategorie: true } }); eine alte Version zählt nicht.
 */
export function marketingConsent(front: Front, jar: CookieJar): boolean {
  if (!front.consent || !front.openaiPixel) return false;
  const raw = jar.get(front.consent.general.cookieName)?.value;
  if (!raw) return false;
  try {
    const stored = JSON.parse(decodeURIComponent(raw)) as { v?: unknown; c?: unknown };
    if (stored.v !== front.consent.general.version) return false;
    const choices = stored.c as Record<string, unknown> | null;
    return Boolean(choices && choices[front.openaiPixel.category] === true);
  } catch {
    return false;
  }
}

/**
 * App „ChatGPT Ads“: was die Conversions API später zur Bestellung braucht. Klick-Referenz
 * (__oppref) und Browser-Referenz (__obref) setzt der OpenAI-Pixel nur mit Einwilligung.
 */
export function conversionTouch(
  front: Front,
  jar: CookieJar,
  h: Headers,
  sourceUrl: string,
): ConversionTouch {
  return {
    consent: marketingConsent(front, jar),
    oppref: cookieValue(jar, "__oppref"),
    obref: cookieValue(jar, "__obref"),
    ipAddress: clientIp(h.get("x-real-ip")),
    userAgent: h.get("user-agent")?.slice(0, 500) ?? null,
    sourceUrl,
  };
}
