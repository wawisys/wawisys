import { headers } from "next/headers";
import { clientIp, takeToken } from "@wawisys/db";

/*
 * Limits für Anmeldung, Magic Link, Registrierung und Passwort. Better Auth zählt nur Anfragen an seinen
 * Router (/api/auth/*) – die Formulare rufen auth.api.* aber direkt aus Server-Actions auf und
 * laufen daran vorbei. Gezählt wird vor allem je E-Mail-Adresse (lässt sich nicht fälschen),
 * zusätzlich je Absender-IP als Bremse gegen viele Adressen von einem Rechner.
 */

const RULES = {
  // Passwort: 10 Versuche je Adresse in 15 Minuten
  "sign-in": { perEmail: 10, perIp: 30, windowMs: 15 * 60_000 },
  // Mails an fremde Adressen: 3 je Adresse in 15 Minuten
  "magic-link": { perEmail: 3, perIp: 10, windowMs: 15 * 60_000 },
  "sign-up": { perEmail: 3, perIp: 10, windowMs: 60 * 60_000 },
  // Passwort vergessen: Mail an fremde Adressen wie beim Anmeldelink
  "password-reset": { perEmail: 3, perIp: 10, windowMs: 15 * 60_000 },
  // Neues Passwort mit Token bzw. Passwort ändern (Schlüssel: Token bzw. Konto-Adresse)
  "password-set": { perEmail: 10, perIp: 30, windowMs: 15 * 60_000 },
} as const;

export type AuthAction = keyof typeof RULES;

/** null = erlaubt; sonst die deutsche Meldung für das Formular */
export async function checkAuthLimit(
  action: AuthAction,
  email: string,
  now = Date.now(),
): Promise<string | null> {
  return checkAuthLimitFor(action, email, await headers(), now);
}

/** Wie checkAuthLimit, mit den Headern der Anfrage (Better-Auth-Hook) */
export function checkAuthLimitFor(
  action: AuthAction,
  email: string,
  h: Pick<Headers, "get">,
  now = Date.now(),
): string | null {
  const rule = RULES[action];
  const ip = clientIp(h.get("x-real-ip"));
  const byEmail = takeToken(`auth:${action}:mail:${email}`, rule.perEmail, now, rule.windowMs);
  const byIp = ip ? takeToken(`auth:${action}:ip:${ip}`, rule.perIp, now, rule.windowMs) : true;
  const wait = byEmail === true ? byIp : byEmail;
  if (wait === true) return null;
  const minutes = Math.max(1, Math.ceil(wait / 60));
  return `Zu viele Versuche. Bitte in ${minutes} ${minutes === 1 ? "Minute" : "Minuten"} erneut versuchen.`;
}
