/*
 * Eigene Domains der Händler ohne Datenbank (ENTSCHEIDUNGEN.md, Punkt 22): Eingabe prüfen und die
 * DNS-Einträge, die der Händler bei seinem Anbieter setzt.
 */

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export type DomainCheck = { ok: true; hostname: string } | { ok: false; error: string };

/**
 * „https://Shop.Firma.de/“ → „shop.firma.de“. Umlaute werden zu Punycode. Abgelehnt: eigene
 * wawisys-Adressen, IPs, Namen ohne Punkt, zu lange Namen.
 */
export function parseDomainInput(input: string, baseDomain: string): DomainCheck {
  const raw = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (!raw) return { ok: false, error: "Bitte eine Domain eingeben, z. B. shop.deine-firma.de." };
  let hostname: string;
  try {
    hostname = new URL(`http://${raw}`).hostname.replace(/\.$/, "");
  } catch {
    return { ok: false, error: "Das ist keine gültige Domain." };
  }
  const labels = hostname.split(".");
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l)) || hostname.length > 253) {
    return { ok: false, error: "Das ist keine gültige Domain." };
  }
  if (/^\d+$/.test(labels.at(-1)!))
    return { ok: false, error: "Bitte eine Domain statt einer IP-Adresse eingeben." };
  const base = baseDomain.toLowerCase();
  if (hostname === base || hostname.endsWith(`.${base}`)) {
    return { ok: false, error: `Adressen unter ${base} vergibt wawisys selbst.` };
  }
  return { ok: true, hostname };
}

export interface DnsRecord {
  type: "A" | "TXT";
  name: string;
  value: string;
  purpose: string;
}

/** Was der Händler einträgt: A-Record, Nachweis für mittwald, Nachweis für wawisys */
export function domainRecords(
  hostname: string,
  verifyToken: string,
  ingressIp: string,
  /** null = kein Nachweis für den Hoster nötig (selbst gehostet) */
  mittwaldTxt: string | null,
): DnsRecord[] {
  return [
    { type: "A", name: hostname, value: ingressIp, purpose: "Leitet die Domain zum Shop" },
    ...(mittwaldTxt === null
      ? []
      : [
          {
            type: "TXT" as const,
            name: hostname,
            value: mittwaldTxt,
            purpose: "Nachweis für den Hoster (mittwald), sonst gibt es kein Zertifikat",
          },
        ]),
    {
      type: "TXT",
      name: `_wawisys-verify.${hostname}`,
      value: verifyToken,
      purpose: "Nachweis, dass die Domain zu deinem Shop gehört",
    },
  ];
}

/** Zweistufige Endungen, unter denen erst die dritte Ebene die Hauptdomain ist */
const SECOND_LEVEL = /\.(?:co|com|org|net|ac|gv|or)\.[a-z]{2}$/;

/** Ist das die Hauptdomain (firma.de, firma.co.uk) und nicht schon eine Subdomain? */
export function isApexDomain(hostname: string): boolean {
  const labels = hostname.split(".").length;
  return SECOND_LEVEL.test(hostname) ? labels === 3 : labels === 2;
}

/**
 * Zur Hauptdomain gehört www und umgekehrt: firma.de ↔ www.firma.de. Andere Subdomains
 * (shop.firma.de) bekommen keinen Partner.
 */
export function wwwCompanion(hostname: string): string | null {
  if (hostname.startsWith("www.")) {
    const apex = hostname.slice(4);
    return isApexDomain(apex) ? apex : null;
  }
  return isApexDomain(hostname) ? `www.${hostname}` : null;
}

/**
 * Welche Domain Hauptadresse wird: die zuerst eingetragene – aber erst, wenn ihr Zertifikat da
 * ist. So wird nicht zufällig www Hauptadresse, nur weil es ein paar Minuten früher fertig war.
 */
export function choosePrimary(
  domains: { id: string; createdAt: Date; sslStatus: string; isPrimary: boolean }[],
): string | null {
  if (domains.some((d) => d.isPrimary)) return null;
  const first = [...domains].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
  return first && first.sslStatus === "active" ? first.id : null;
}
