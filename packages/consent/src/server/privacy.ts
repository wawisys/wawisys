import { createHash } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";

/** IPv4: letztes Oktett → 0. IPv6: auf /48 kürzen. Sonst leer. */
export function anonymizeIp(ip: string | null | undefined): string {
  if (!ip) return "";
  const clean = ip.trim().replace(/^::ffff:/i, "");
  if (isIPv4(clean)) {
    return clean.replace(/\.\d+$/, ".0");
  }
  if (isIPv6(clean)) {
    const full = expandIPv6(clean);
    return full.slice(0, 3).join(":") + "::";
  }
  return "";
}

function expandIPv6(ip: string): string[] {
  const [head = "", tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const missing = ip.includes("::") ? 8 - h.length - t.length : 0;
  return [...h, ...Array<string>(missing).fill("0"), ...t].map((p) =>
    p.toLowerCase().replace(/^0+(?=.)/, ""),
  );
}

/**
 * Client-IP: bei mittwald setzt der Ingress X-Real-IP selbst, der Browser kann sie nicht
 * fälschen. X-Forwarded-For dagegen kommt (teilweise) vom Client – nicht verwenden
 * (wie die Anmeldebremse, docs/ENTSCHEIDUNGEN.md Punkt 36).
 */
export function clientIpFromHeaders(headers: Headers): string {
  return headers.get("x-real-ip")?.trim() ?? "";
}

export function hashUserAgent(ua: string | null | undefined, secret: string): string {
  if (!ua) return "";
  return createHash("sha256")
    .update(ua + secret)
    .digest("hex");
}

/**
 * Einfaches Rate-Limit im Speicher (pro Container).
 * Bei mehreren Instanzen ggf. durch Redis o. Ä. ersetzen.
 */
export function createMemoryRateLimiter(limit = 30, windowMs = 60_000) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (key: string): boolean => {
    const now = Date.now();
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    }
    const e = hits.get(key);
    if (!e || e.reset < now) {
      hits.set(key, { n: 1, reset: now + windowMs });
      return true;
    }
    e.n += 1;
    return e.n <= limit;
  };
}
