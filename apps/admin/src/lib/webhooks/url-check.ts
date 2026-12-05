import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/*
 * Schutz vor SSRF: Server-Abrufe von Adressen, die Nutzer angeben (Webhook-Ziele, Shop-Adressen
 * beim Umzug, Produktbilder), dürfen nicht ins eigene Netz zeigen – localhost, private Netze,
 * Link-Local inkl. Cloud-Metadaten 169.254.169.254, Carrier-NAT, IPv6-ULA und alle Schreibweisen,
 * die eine IPv4-Adresse in IPv6 verpacken (::ffff:7f00:1, ::7f00:1, 64:ff9b::/96, 6to4).
 * checkWebhookUrl prüft beim Anlegen, damit die Meldung im Formular steht; die eigentliche
 * Sperre sitzt in lib/safe-fetch.ts beim Verbindungsaufbau (sonst DNS-Rebinding).
 * Lokal (Entwicklung) sind http und private Adressen erlaubt, damit man testen kann.
 */

const BLOCKED = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3], // Multicast und reserviert bis 255.255.255.255
] as const)
  BLOCKED.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["100::", 64], // Discard
  ["2001::", 32], // Teredo
  ["2001:db8::", 32], // Dokumentation
  ["64:ff9b:1::", 48], // lokales NAT64
  ["fc00::", 7], // ULA
  ["fe80::", 10], // Link-Local
  ["fec0::", 10], // Site-Local (veraltet)
  ["ff00::", 8], // Multicast
] as const)
  BLOCKED.addSubnet(net, prefix, "ipv6");

/** IPv6 in acht 16-Bit-Gruppen; null, wenn es keine gültige Adresse ist */
function hextets(ip: string): number[] | null {
  let v = ip.toLowerCase().replace(/%.*$/, "");
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (dotted) {
    const [a, b, c, d] = dotted[1]!.split(".").map(Number) as [number, number, number, number];
    v =
      v.slice(0, -dotted[1]!.length) +
      `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = v.split("::") as [string, string | undefined];
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;
  const groups = [...left, ...Array<string>(fill).fill("0"), ...right].map((g) => parseInt(g, 16));
  return groups.length === 8 && groups.every((g) => g >= 0 && g <= 0xffff) ? groups : null;
}

/** In IPv6 verpackte IPv4-Adresse (mapped, compatible, NAT64, 6to4) oder null */
function embeddedIpv4(g: number[]): string | null {
  const v4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  const zeros = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  if (zeros(0, 5) && g[5] === 0xffff) return v4(g[6]!, g[7]!); // ::ffff:a.b.c.d
  if (zeros(0, 6) && (g[6] !== 0 || g[7]! > 1)) return v4(g[6]!, g[7]!); // ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6)) return v4(g[6]!, g[7]!); // NAT64
  if (g[0] === 0x2002) return v4(g[1]!, g[2]!); // 6to4
  return null;
}

export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip.replace(/%.*$/, ""));
  if (version === 4) return BLOCKED.check(ip, "ipv4");
  if (version !== 6) return true; // Unbekanntes Format: lieber sperren
  const groups = hextets(ip);
  if (!groups) return true;
  const inner = embeddedIpv4(groups);
  if (inner) return BLOCKED.check(inner, "ipv4");
  return BLOCKED.check(groups.map((x) => x.toString(16)).join(":"), "ipv6");
}

export class WebhookUrlError extends Error {}

export async function checkWebhookUrl(raw: string, { allowPrivate = false } = {}): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WebhookUrlError("Keine gültige Adresse.");
  }
  if (url.protocol !== "https:" && !(allowPrivate && url.protocol === "http:")) {
    throw new WebhookUrlError("Nur https-Adressen sind erlaubt.");
  }
  if (url.username || url.password)
    throw new WebhookUrlError("Zugangsdaten in der Adresse sind nicht erlaubt.");
  if (allowPrivate) return url;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [host]
    : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (addresses.length === 0) throw new WebhookUrlError("Der Hostname lässt sich nicht auflösen.");
  if (addresses.some(isBlockedIp))
    throw new WebhookUrlError("Interne Adressen sind nicht erlaubt.");
  return url;
}
