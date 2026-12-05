import { isIP } from "node:net";

/*
 * Einfaches Fenster-Limit im Speicher des Prozesses (ein Container): je API-Schlüssel,
 * je OAuth-Token, für die Anmeldewege (admin lib/auth-limit.ts) und die Kasse im Shop. Bei
 * mehreren Containern gälte das Limit je Container – dann in Postgres oder Redis zählen.
 */

const windows = new Map<string, { start: number; count: number; ms: number }>();

export const API_LIMIT_PER_MINUTE = 120;

/** Obergrenze der gemerkten Schlüssel – ab dann fallen zuerst abgelaufene, dann die ältesten */
const MAX_KEYS = 20_000;

/** true = erlaubt; sonst Sekunden bis zum nächsten Fenster */
export function takeToken(
  key: string,
  limit = API_LIMIT_PER_MINUTE,
  now = Date.now(),
  windowMs = 60_000,
): true | number {
  const window = windows.get(key);
  if (!window || now - window.start >= window.ms) {
    windows.delete(key);
    windows.set(key, { start: now, count: 1, ms: windowMs });
    if (windows.size > MAX_KEYS) prune(now);
    return true;
  }
  if (window.count < limit) {
    window.count++;
    return true;
  }
  return Math.ceil((window.start + window.ms - now) / 1000);
}

/*
 * Nicht alles verwerfen: Sonst setzte jemand mit vielen erfundenen Schlüsseln (z. B. E-Mail-
 * Adressen beim Login) auch die laufenden Sperren zurück. Map hält die Einfügereihenfolge, also
 * stehen die ältesten Fenster vorn.
 */
function prune(now: number) {
  for (const [key, w] of windows) if (now - w.start >= w.ms) windows.delete(key);
  for (const key of windows.keys()) {
    if (windows.size <= MAX_KEYS * 0.9) break;
    windows.delete(key);
  }
}

/**
 * Absender-IP für die IP-Bremse aus X-Real-IP. Gemessen am 26.10. bei mittwald: Der Ingress setzt
 * X-Real-IP immer selbst auf den Besucher (gefälschte Werte kommen nicht an) und verschiebt einen
 * mitgeschickten X-Forwarded-For nach X-Original-Forwarded-For. Der letzte Eintrag in
 * X-Forwarded-For ist dagegen oft ein geteilter Proxy-Knoten (100.64.0.0/10) – darauf gezählt,
 * träfe eine Sperre alle. Lokal fehlt der Header, dann zählt nur das Limit je Adresse.
 */
export function clientIp(realIp: string | null): string | null {
  const ip = realIp?.trim();
  return ip && isIP(ip) ? ip : null;
}
