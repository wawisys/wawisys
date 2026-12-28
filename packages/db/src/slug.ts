/**
 * Subdomains, die nie ein Shop-Slug sein dürfen. Shops liegen direkt unter wawisys.com
 * (`<slug>.wawisys.com`) und teilen sich den Namensraum mit unseren eigenen Diensten.
 * `demo` gehört unserem Demo-Shop (demo.wawisys.com) und wird nur per Seed vergeben.
 */
export const RESERVED_SLUGS = new Set([
  // Eigene Dienste
  "admin",
  "api",
  "app",
  "assets",
  "auth",
  "cdn",
  "demo",
  "dev",
  "docs",
  "files",
  "id",
  "img",
  "login",
  "mcp",
  "media",
  "staging",
  "static",
  "status",
  "test",
  // Marketing und Kontakt
  "blog",
  "hello",
  "hilfe",
  "help",
  "info",
  "kontakt",
  "news",
  "preise",
  "presse",
  "support",
  // Mail und DNS
  "autoconfig",
  "autodiscover",
  "ftp",
  "imap",
  "mail",
  "ns1",
  "ns2",
  "pop",
  "smtp",
  "webmail",
  // Verwechselbar
  "shop",
  "shops",
  "wawisys",
  "www",
]);

/** Gleiche Regel wie die CHECK-Constraints auf tenants.slug und shops.slug. */
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug) && !slug.includes("--") && !RESERVED_SLUGS.has(slug);
}

/** Adressen von Artikeln und Kategorien: länger als ein Shop-Name, damit Teil und Gerät hineinpassen */
export const PRODUCT_SLUG_MAX = 80;

/** Selbst gewählte Artikeladresse: a–z, 0–9 und einzelne Bindestriche, höchstens 80 Zeichen */
export function isValidProductSlug(slug: string): boolean {
  return slug.length <= PRODUCT_SLUG_MAX && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

export const PRODUCT_SLUG_RULE = `Nur a–z, 0–9 und einzelne Bindestriche, höchstens ${PRODUCT_SLUG_MAX} Zeichen.`;

/** Vorschlag aus dem Firmennamen: „Müller & Söhne GmbH“ → „mueller-soehne-gmbh“. */
export function slugify(name: string, max = 40): string {
  return name
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}
