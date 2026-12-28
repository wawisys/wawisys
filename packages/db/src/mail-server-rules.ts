/*
 * Eigener Mailserver des Händlers (KI Automat Sprint 5) – reine Regeln, ohne Netz: Eingaben,
 * Schutz vor internen Zielen, Auswertung von SPF, DKIM und DMARC, Testadressen außerhalb der
 * Produktion. Netz (SMTP, DNS) macht der Admin, damit Tests ohne Internet laufen.
 */

/** Übliche Ports für Mailversand: SMTP, SMTPS, Submission, Ausweichport vieler Anbieter */
export const MAIL_PORTS = [25, 465, 587, 2525] as const;
export const MAIL_PER_HOUR = { min: 1, max: 10_000, default: 100 } as const;

const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const SELECTOR = /^[a-z0-9]([a-z0-9._-]{0,61}[a-z0-9])?$/i;
const EMAIL = /^[^\s@<>"]{1,64}@([^\s@<>"]{1,253})$/;

export interface MailServerInput {
  host: string;
  port: number;
  username: string;
  fromName: string;
  fromAddress: string;
  dkimSelector: string;
  perHour: number;
}

/** Domain der Absenderadresse, klein geschrieben; null = keine gültige Adresse */
export function mailDomain(address: string): string | null {
  const m = EMAIL.exec(address.trim());
  const domain = m?.[1]?.toLowerCase() ?? null;
  return domain && HOSTNAME.test(domain) ? domain : null;
}

/** Deutsche Fehlermeldung oder null. `production` = nur die üblichen Ports */
export function mailServerProblem(input: MailServerInput, production: boolean): string | null {
  const host = input.host.trim();
  // Lokal (Mailpit) auch „localhost“; im Betrieb nur echte Hostnamen
  if (!(HOSTNAME.test(host) || (!production && host === "localhost")))
    return "Server: bitte den Hostnamen deines Mailservers, z. B. smtp.ionos.de.";
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535)
    return "Port: eine Zahl, meist 587 oder 465.";
  if (production && !(MAIL_PORTS as readonly number[]).includes(input.port))
    return `Port: erlaubt sind ${MAIL_PORTS.join(", ")}.`;
  if (!input.username.trim()) return "Benutzername fehlt (meist die Mailadresse).";
  if (!input.fromName.trim() || input.fromName.length > 80)
    return "Absendername: 1 bis 80 Zeichen, z. B. der Name deines Shops.";
  if (/[\r\n<>"]/.test(input.fromName)) return 'Absendername ohne Zeilenumbruch und < > ".';
  if (!mailDomain(input.fromAddress))
    return "Absenderadresse ungültig, z. B. angebote@deinshop.de.";
  if (!SELECTOR.test(input.dkimSelector.trim()))
    return "DKIM-Selektor: steht in der Anleitung deines Anbieters, z. B. „default“ oder „s1“.";
  if (
    !Number.isInteger(input.perHour) ||
    input.perHour < MAIL_PER_HOUR.min ||
    input.perHour > MAIL_PER_HOUR.max
  )
    return `Mails je Stunde: ${MAIL_PER_HOUR.min} bis ${MAIL_PER_HOUR.max}.`;
  return null;
}

/** Interne, private oder besondere Adressen – dorthin verbindet wawisys im Betrieb nie (SSRF) */
export function isPrivateAddress(ip: string): boolean {
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i.exec(ip);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  return (
    v6 === "::" ||
    v6 === "::1" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") ||
    v6.startsWith("fe8") ||
    v6.startsWith("fe9") ||
    v6.startsWith("fea") ||
    v6.startsWith("feb") ||
    v6.startsWith("ff")
  );
}

export interface DnsCheck {
  ok: boolean;
  message: string;
}

/** TXT-Einträge kommen in Stücken – je Eintrag zusammensetzen */
const joined = (records: string[][]) => records.map((r) => r.join(""));

export function evaluateSpf(domain: string, records: string[][]): DnsCheck {
  const spf = joined(records).filter((r) => /^v=spf1(\s|$)/i.test(r.trim()));
  if (spf.length === 0)
    return {
      ok: false,
      message: `Kein SPF-Eintrag für ${domain}. Dein Mailanbieter nennt den Eintrag (TXT, beginnt mit „v=spf1“).`,
    };
  if (spf.length > 1)
    return { ok: false, message: `Mehrere SPF-Einträge für ${domain} – erlaubt ist genau einer.` };
  return { ok: true, message: `SPF gefunden: ${spf[0]!.slice(0, 120)}` };
}

export function evaluateDmarc(domain: string, records: string[][]): DnsCheck {
  const dmarc = joined(records).find((r) => /^v=DMARC1(\s*;|$)/i.test(r.trim()));
  if (!dmarc)
    return {
      ok: false,
      message: `Kein DMARC-Eintrag unter _dmarc.${domain}. Mindestens „v=DMARC1; p=none“ (TXT).`,
    };
  const policy = /;\s*p=(none|quarantine|reject)/i.exec(dmarc)?.[1]?.toLowerCase();
  return {
    ok: true,
    message:
      policy === "none"
        ? "DMARC gefunden (p=none – Postfächer beobachten nur)."
        : `DMARC gefunden${policy ? ` (p=${policy})` : ""}.`,
  };
}

export function evaluateDkim(domain: string, selector: string, records: string[][]): DnsCheck {
  const name = `${selector}._domainkey.${domain}`;
  const key = joined(records).find((r) => /(^|;)\s*p=/i.test(r));
  if (!key)
    return {
      ok: false,
      message: `Kein DKIM-Schlüssel unter ${name}. Selektor prüfen oder DKIM beim Anbieter einschalten.`,
    };
  if (/(^|;)\s*p=\s*(;|$)/i.test(key))
    return { ok: false, message: `Der DKIM-Schlüssel unter ${name} ist zurückgezogen (leer).` };
  return { ok: true, message: `DKIM-Schlüssel unter ${name} gefunden.` };
}

/**
 * Außerhalb der Produktion bekommen Werbemails nur freigegebene Testadressen (MAIL_ALLOWLIST:
 * Adressen oder „@domain“, durch Komma getrennt). Ohne Liste niemand – so verlässt keine
 * Angebotsmail aus Entwicklung oder Staging versehentlich das Haus.
 */
export function allowedRecipient(email: string, allowlist: string[], production: boolean): boolean {
  if (production) return true;
  const address = email.trim().toLowerCase();
  return allowlist.some((entry) => {
    const e = entry.trim().toLowerCase();
    if (!e) return false;
    return e.startsWith("@") || e.startsWith(".") ? address.endsWith(e) : address === e;
  });
}
