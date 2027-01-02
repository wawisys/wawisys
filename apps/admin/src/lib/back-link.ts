/**
 * Ziel des grünen „Zurück“-Knopfs im Admin (Len, 13.12.): ab der zweiten Menüebene führt er eine
 * Ebene nach oben. Erste Ebene sind die Menüpunkte und die Reiter (Artikel/Lager, Kunden/
 * Rabatte/Newsletter …) – dort gibt es keinen Knopf. Seiten unter „Einstellungen“ führen zur
 * Übersicht /mehr, weil es /einstellungen selbst nicht gibt.
 *
 * ROUTES muss alle Seiten unter app/(app) enthalten; back-link.test.ts prüft das gegen die Dateien.
 */
export const ROUTES = [
  "/",
  "/abos",
  "/abos/[id]",
  "/abos/auswertung",
  "/abos/kalender",
  "/abos/massen",
  "/abos/neu",
  "/abos/prognose",
  "/abos/umzug",
  "/automat",
  "/automat/banner",
  "/automat/einstellungen",
  "/automat/lauf/[id]",
  "/automat/mail",
  "/automat/nachbestellen",
  "/automat/nachbestellen/[variantId]",
  "/automat/nachbestellen/vorlage",
  "/automat/neu",
  "/automat/preise",
  "/automat/protokoll",
  "/automat/restposten",
  "/apps",
  "/apps/[slug]",
  "/apps/eigene",
  "/apps/eigene/[id]",
  "/apps/eigene/neu",
  "/apps/seite/[id]",
  "/artikel",
  "/artikel/[id]",
  "/artikel/[id]/ebay",
  "/artikel/[id]/amazon",
  "/artikel/[id]/otto",
  "/artikel/import",
  "/artikel/import/[id]",
  "/artikel/kategorien",
  "/artikel/kategorien/[id]",
  "/artikel/neu",
  "/bestellungen",
  "/bestellungen/[id]",
  "/bestellungen/archiv",
  "/bestellungen/archiv/[id]",
  "/bestellungen/auswertung",
  "/bestellungen/etiketten",
  "/bestellungen/offene-posten",
  "/bestellungen/packen",
  "/bewertungen",
  "/bewertungen/fragen",
  "/bewertungen/kundenfragen",
  "/bewertungen/mails",
  "/bewertungen/mails/[key]",
  "/bewertungen/umzug",
  "/bewertungen/umzug/[id]",
  "/einkauf",
  "/einkauf/[id]",
  "/einkauf/lagerwert",
  "/einkauf/lieferanten",
  "/einkauf/lieferanten/[id]",
  "/einkauf/lieferanten/import",
  "/einkauf/lieferanten/neu",
  "/einkauf/neu",
  "/einkauf/vorschlag",
  "/einstellungen/abos",
  "/einstellungen/abos/[id]",
  "/einstellungen/abos/mails",
  "/einstellungen/abos/mails/[key]",
  "/einstellungen/abos/neu",
  "/einstellungen/api-schluessel",
  "/einstellungen/bewertungen",
  "/einstellungen/buchhaltung",
  "/einstellungen/chatgpt-ads",
  "/einstellungen/cookie-banner",
  "/einstellungen/domains",
  "/einstellungen/e-mail",
  "/einstellungen/firma",
  "/einstellungen/google-shopping",
  "/einstellungen/lager",
  "/einstellungen/livegang",
  "/einstellungen/marktplaetze",
  "/einstellungen/passwort",
  "/einstellungen/rechtliches",
  "/einstellungen/rechtstexte",
  "/einstellungen/shop",
  "/einstellungen/shop/medien",
  "/einstellungen/shop/seiten",
  "/einstellungen/tarif",
  "/einstellungen/team",
  "/einstellungen/umzug",
  "/einstellungen/umzug/[anbieter]",
  "/einstellungen/umzug/assistent",
  "/einstellungen/versand",
  "/einstellungen/webhooks",
  "/einstellungen/zahlung",
  "/hilfe",
  "/inhalte",
  "/inhalte/[id]",
  "/inhalte/neu",
  "/kunden",
  "/kunden/[id]",
  "/kunden/gruppen",
  "/kunden/gruppen/[id]",
  "/kunden/gruppen/[id]/preisliste/import",
  "/kunden/gruppen/zuordnen",
  "/kunden/neu",
  "/kunden/newsletter",
  "/kunden/newsletter/versand",
  "/kunden/newsletter/versand/[id]",
  "/kunden/rabattcodes",
  "/kunden/rabattcodes/[id]",
  "/kunden/rabattcodes/aktionen",
  "/kunden/rabattcodes/aktionen/[id]",
  "/kunden/rabattcodes/aktionen/neu",
  "/kunden/rabattcodes/neu",
  "/lager",
  "/lager/[variantId]",
  "/lager/chargen",
  "/lager/chargen/[id]",
  "/lager/eingang",
  "/lager/inventur",
  "/lager/mhd",
  "/medien",
  "/mehr",
  "/menue",
  "/seo",
  "/seo/[art]/[id]",
] as const;

/** Erste Ebene: Menüpunkte und Reiter – ohne Knopf */
const TOP = new Set([
  "/",
  "/mehr",
  "/artikel",
  "/lager",
  "/einkauf",
  "/automat",
  "/bestellungen",
  "/abos",
  "/kunden",
  "/bewertungen",
  "/kunden/rabattcodes",
  "/kunden/gruppen",
  "/kunden/newsletter",
  "/inhalte",
  "/medien",
  "/menue",
  "/seo",
  "/hilfe",
]);

/** Im Menü links, auf dem Handy aber nur über „Einstellungen“ erreichbar */
const MOBILE_VIA_SETTINGS = new Set([
  "/automat",
  "/inhalte",
  "/medien",
  "/menue",
  "/seo",
  "/hilfe",
]);

/** Seiten, die fachlich unter einer anderen Seite hängen als ihr Pfad sagt */
const OVERRIDES: Record<string, string> = {
  "/apps": "/mehr",
  "/bewertungen/mails": "/einstellungen/bewertungen",
  "/bewertungen/fragen": "/einstellungen/bewertungen",
};

const PATTERNS = ROUTES.map((route) => route.split("/").filter(Boolean));

function isRoute(segments: string[]): boolean {
  return PATTERNS.some(
    (pattern) =>
      pattern.length === segments.length &&
      pattern.every((part, i) => part.startsWith("[") || part === segments[i]),
  );
}

export interface BackTarget {
  href: string;
  /** nur auf dem Handy zeigen (am Rechner steht die Seite im Menü links) */
  mobileOnly: boolean;
}

export function backTarget(pathname: string): BackTarget | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (MOBILE_VIA_SETTINGS.has(path)) return { href: "/mehr", mobileOnly: true };
  if (TOP.has(path)) return null;
  const override = OVERRIDES[path];
  if (override) return { href: override, mobileOnly: false };
  // „/apps/seite“ gibt es nicht, sähe aber wie /apps/[slug] aus
  if (path.startsWith("/apps/seite/")) return { href: "/apps", mobileOnly: false };
  const segments = path.split("/").filter(Boolean);
  for (let n = segments.length - 1; n >= 1; n--) {
    const prefix = segments.slice(0, n);
    if (isRoute(prefix)) return { href: `/${prefix.join("/")}`, mobileOnly: false };
  }
  return { href: segments[0] === "einstellungen" ? "/mehr" : "/", mobileOnly: false };
}
