/*
 * Host-Auflösung der Storefront (Konzept: „Architektur & Stack“). Der Ingress leitet alle
 * Shop-Hosts hierher; welcher Shop gemeint ist, entscheidet allein der Hostname.
 */

export type HostTarget = { type: "slug"; slug: string } | { type: "domain"; hostname: string };

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Host-Header ohne Port, klein, ohne Punkt am Ende; null bei ungültigen Zeichen. */
export function normalizeHost(header: string | null): string | null {
  if (!header) return null;
  const host = header.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (host.length === 0 || host.length > 253) return null;
  const labels = host.split(".");
  return labels.every((label) => LABEL.test(label)) ? host : null;
}

/**
 * `<slug>.<base>` → Shop per Slug, jeder andere Host → eigene Domain (Phase D).
 * Die Basis selbst, `www.<base>` und tiefere Subdomains gehören zu keinem Shop.
 */
export function resolveHost(header: string | null, baseDomain: string): HostTarget | null {
  const host = normalizeHost(header);
  if (!host) return null;
  const base = baseDomain.toLowerCase();
  if (host === base) return null;
  if (host.endsWith(`.${base}`)) {
    const sub = host.slice(0, -(base.length + 1));
    if (sub.includes(".") || sub === "www") return null;
    return { type: "slug", slug: sub };
  }
  // Ohne Punkt (z. B. „localhost“) kann es keine Händler-Domain sein
  if (!host.includes(".")) return null;
  return { type: "domain", hostname: host };
}

/**
 * Schlüssel im internen Pfad /site/<key>/…: Slugs enthalten nie einen Punkt, Domains immer –
 * daran unterscheidet die Seite beide wieder.
 */
export function siteKey(target: HostTarget): string {
  return target.type === "slug" ? target.slug : target.hostname;
}

export function targetFromKey(key: string): HostTarget {
  return key.includes(".") ? { type: "domain", hostname: key } : { type: "slug", slug: key };
}

/** Nur lokal: `localhost:3101/s/<slug>/…` – Safari löst `*.localhost` nicht auf (macOS-Resolver). */
const DEV_PATH = /^\/s\/([a-z0-9-]+)(\/.*)?$/;

export interface SiteRewrite {
  key: string;
  pathname: string;
  /** Präfix für Links im Shop: „“ auf eigener (Sub-)Domain, „/s/<slug>“ im lokalen Pfad-Modus */
  base: string;
}

/**
 * Hostname (und lokal den Pfad) auf den internen Pfad /site/<key>/<pfad> abbilden.
 * Die Pfad-Variante gilt nur, wenn `dev` gesetzt ist und der Host selbst localhost ist.
 */
export function resolveRequest(
  header: string | null,
  pathname: string,
  baseDomain: string,
  dev: boolean,
): SiteRewrite | null {
  if (dev && normalizeHost(header) === "localhost") {
    const match = DEV_PATH.exec(pathname);
    if (!match) return null;
    return { key: match[1]!, pathname: match[2] ?? "/", base: `/s/${match[1]}` };
  }
  const target = resolveHost(header, baseDomain);
  return target ? { key: siteKey(target), pathname, base: "" } : null;
}
