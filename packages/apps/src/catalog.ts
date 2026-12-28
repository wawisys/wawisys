import { z } from "zod";
import { PERMISSIONS, type Permission } from "@wawisys/db/roles";

/*
 * Katalog des App-Marktplatzes (Sprint F1, Vorlage docs/design/marktplatz.html). Nur Apps aus
 * Konzept und Roadmap, keine erfundenen Partner. Berechtigungen nur aus PERMISSIONS
 * (packages/db/src/roles.ts) – für „Bald“-Apps, deren Rechte es noch nicht gibt
 * (z. B. invoices:read, discounts:write), bleibt die Liste leer, bis die Funktion kommt.
 */

export const CATEGORIES = {
  import: "Umzug & Import",
  payment: "Zahlung",
  shipping: "Versand",
  accounting: "Buchhaltung",
  marketing: "Marketing",
  ai: "KI",
  shop: "Shop-Blöcke",
  channels: "Marktplätze",
} as const;

export type Category = keyof typeof CATEGORIES;

export const WIRKT_IN = { admin: "Warenwirtschaft", shop: "Shop" } as const;

/** live: installierbar · builtin: fest eingebaut (Einstellungen) · soon: angekündigt */
export type CatalogStatus = "live" | "builtin" | "soon";
/** Wie eine App einer Firma angezeigt wird – „installed“ nur im Backend */
export type AppStatus = CatalogStatus | "installed";

export const ICON_TONES = ["brand", "info", "warning", "danger", "neutral"] as const;

const permission = z
  .string()
  .refine((p) => Object.hasOwn(PERMISSIONS, p), "Unbekannte Berechtigung")
  .transform((p) => p as Permission);

export const appSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  /** Zwei Zeichen fürs Icon */
  kuerzel: z.string().min(1).max(2),
  ton: z.enum(ICON_TONES),
  kurz: z.string().min(1).max(140),
  beschreibung: z.array(z.string().min(1)).min(1),
  kategorie: z.enum(Object.keys(CATEGORIES) as [Category, ...Category[]]),
  anbieter: z.enum(["wawisys", "partner"]),
  wirktIn: z.array(z.enum(["admin", "shop"])).min(1),
  status: z.enum(["live", "builtin", "soon"]),
  /** „folgt“: Preis steht noch nicht fest (angekündigte Apps) */
  preis: z.enum(["kostenlos", "folgt"]),
  berechtigungen: z.array(permission),
  /** Interner Link im Backend, wohin „Öffnen“ bzw. „Einrichten“ führt */
  ziel: z.string().startsWith("/").optional(),
  empfohlen: z.boolean().default(false),
});

export type App = z.output<typeof appSchema>;

const IMPORT_RIGHTS = ["import:run", "products:write", "stock:write", "customers:write"];

const importer = (
  id: string,
  name: string,
  kuerzel: string,
  kurz: string,
  quelle: string,
  extra: Partial<z.input<typeof appSchema>> = {},
): z.input<typeof appSchema> => ({
  id,
  slug: id,
  name: `Umzug von ${name}`,
  kuerzel,
  ton: "brand",
  kurz,
  beschreibung: [
    `Verbinde ${name} mit einem Lese-Zugang. wawisys holt Artikel, Varianten, Bilder, Bestand und Kunden in einem Lauf – erst als Probelauf mit Bericht, dann im Hintergrund.`,
    "Ein erneuter Abgleich bis zum Umzugstag aktualisiert per SKU, statt doppelt anzulegen.",
  ],
  kategorie: "import",
  anbieter: "wawisys",
  wirktIn: ["admin"],
  status: "live",
  preis: "kostenlos",
  berechtigungen: IMPORT_RIGHTS,
  ziel: `/einstellungen/umzug/${quelle}`,
  ...extra,
});

const RAW: z.input<typeof appSchema>[] = [
  importer(
    "shopify",
    "Shopify",
    "Sh",
    "Artikel, Varianten, Bilder, Bestand und Kunden übernehmen, alte Adressen weiterleiten.",
    "shopify",
    { empfohlen: true },
  ),
  importer(
    "woocommerce",
    "WooCommerce",
    "Wo",
    "Einfache und variable Produkte, Kategorien, Bestand und Kunden – mit Weiterleitungen.",
    "woocommerce",
  ),
  importer(
    "shopware",
    "Shopware 6",
    "Sw",
    "Produkte mit Varianten, Medien, Kunden und SEO-Adressen als Weiterleitungen.",
    "shopware",
  ),
  importer(
    "plentyone",
    "plentyONE",
    "pl",
    "Artikel und Varianten, Bestände aus mehreren Lagern zusammengefasst.",
    "plenty",
  ),
  importer(
    "weclapp",
    "weclapp",
    "we",
    "Artikel, Variantenartikel, Bestände und Kunden aus deiner Warenwirtschaft.",
    "weclapp",
  ),
  importer(
    "billbee",
    "Billbee",
    "Bb",
    "Artikel, Bestände und Kunden aus deiner Auftragsverwaltung.",
    "billbee",
  ),
  {
    id: "claude",
    slug: "claude",
    name: "Claude",
    kuerzel: "Cl",
    ton: "info",
    kurz: "wawisys per Chat bedienen – Claude darf nie mehr als du selbst.",
    beschreibung: [
      "Verbinde wawisys mit claude.ai, Claude Desktop oder Claude Code und arbeite per Chat: Artikel suchen und pflegen, Bestand prüfen und buchen, Bestellungen abarbeiten, Umsätze auswerten.",
      "Claude handelt immer mit den Rechten der angemeldeten Person und stimmt Änderungen vorher ab. Stornos und Erstattungen gehen nur im Admin.",
      "Auch den Shop gestalten: Claude ändert nur einen Entwurf und gibt dir einen Vorschau-Link – veröffentlicht wird von dir unter Einstellungen → Shop gestalten.",
    ],
    kategorie: "ai",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "live",
    preis: "kostenlos",
    berechtigungen: [
      "products:read",
      "products:write",
      "stock:read",
      "stock:write",
      "orders:read",
      "orders:pay",
      "orders:ship",
      "reports:read",
      "shop:design",
    ],
    ziel: "/einstellungen/api-schluessel",
    empfohlen: true,
  },
  {
    id: "mollie",
    slug: "mollie",
    name: "Mollie",
    kuerzel: "Mo",
    ton: "neutral",
    kurz: "Karte, PayPal, Klarna, Apple Pay, iDEAL und mehr. Eingebaut unter Einstellungen → Zahlung.",
    beschreibung: [
      "Mollie ist fest eingebaut: API-Schlüssel unter Einstellungen → Zahlung eintragen, fertig. Das Geld geht direkt auf dein Mollie-Konto.",
      "Stornos erstatten automatisch über Mollie.",
    ],
    kategorie: "payment",
    anbieter: "wawisys",
    wirktIn: ["shop"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: [],
    ziel: "/einstellungen/zahlung",
  },
  {
    id: "stripe",
    slug: "stripe",
    name: "Stripe",
    kuerzel: "St",
    ton: "neutral",
    kurz: "Karte, Apple Pay und Google Pay über deinen Stripe-Account. Eingebaut unter Einstellungen → Zahlung.",
    beschreibung: [
      "Stripe ist fest eingebaut: Secret Key unter Einstellungen → Zahlung eintragen. Kunden zahlen auf der Bezahlseite von Stripe, das Geld geht direkt auf dein Stripe-Konto.",
      "Stornos erstatten automatisch über Stripe. Für Abos im Warenkorb wird Stripe vorerst nicht angeboten.",
    ],
    kategorie: "payment",
    anbieter: "wawisys",
    wirktIn: ["shop"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: [],
    ziel: "/einstellungen/zahlung",
  },
  {
    id: "paypal",
    slug: "paypal",
    name: "PayPal",
    kuerzel: "PP",
    ton: "neutral",
    kurz: "PayPal direkt über dein PayPal-Geschäftskonto. Eingebaut unter Einstellungen → Zahlung.",
    beschreibung: [
      "PayPal ist fest eingebaut: Client-ID und Secret deiner PayPal-REST-App unter Einstellungen → Zahlung eintragen. Das Geld geht direkt auf dein PayPal-Konto.",
      "Stornos erstatten automatisch über PayPal. Für Abos im Warenkorb wird PayPal vorerst nicht angeboten.",
    ],
    kategorie: "payment",
    anbieter: "wawisys",
    wirktIn: ["shop"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: [],
    ziel: "/einstellungen/zahlung",
  },
  {
    id: "sendcloud",
    slug: "sendcloud",
    name: "Sendcloud",
    kuerzel: "Sc",
    ton: "warning",
    kurz: "Versandetiketten für mehrere Versanddienstleister, Sendungsnummer automatisch. Eingebaut unter Einstellungen → Versand.",
    beschreibung: [
      "Fest eingebaut: API-Schlüssel aus Sendcloud unter Einstellungen → Versand eintragen. Das Etikett entsteht direkt aus der Bestellung, die Sendungsnummer landet in der Bestellung und in der Versandmail.",
    ],
    kategorie: "shipping",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: ["orders:read", "orders:ship"],
    ziel: "/einstellungen/versand",
  },
  {
    id: "dhl",
    slug: "dhl",
    name: "DHL-Versandlabel",
    kuerzel: "DH",
    ton: "warning",
    kurz: "Label aus der Bestellung drucken, Sendungsnummer automatisch eintragen. Eingebaut unter Einstellungen → Versand.",
    beschreibung: [
      "Fest eingebaut: DHL-Etiketten direkt aus der Bestellung, ohne Umweg über das DHL-Portal. Zugangsdaten unter Einstellungen → Versand eintragen.",
    ],
    kategorie: "shipping",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: ["orders:read", "orders:ship"],
    ziel: "/einstellungen/versand",
  },
  {
    id: "datev",
    slug: "datev",
    name: "DATEV-Export",
    kuerzel: "DA",
    ton: "neutral",
    kurz: "Rechnungen und Umsätze im DATEV-Format für deine Steuerkanzlei. Eingebaut unter Einstellungen → Buchhaltung.",
    beschreibung: [
      "Fest eingebaut: DATEV-Buchungsstapel (EXTF) für einen Zeitraum herunterladen, auf Wunsch mit allen Rechnungs-PDFs als ZIP. Berater- und Mandantennummer einmal eintragen, SKR03 oder SKR04 wählen.",
    ],
    kategorie: "accounting",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: [],
    ziel: "/einstellungen/buchhaltung",
  },
  {
    id: "e-rechnung",
    slug: "e-rechnung",
    name: "E-Rechnung",
    kuerzel: "eR",
    ton: "neutral",
    kurz: "ZUGFeRD und XRechnung für Geschäftskunden und Behörden. Jede neue Rechnung ist eine E-Rechnung.",
    beschreibung: [
      "Fest eingebaut: Jede neue Rechnung entsteht als ZUGFeRD-PDF (Profil EN 16931, PDF/A-3) mit eingebetteter XML. Für Behörden lädst du in der Bestellung zusätzlich eine XRechnung herunter.",
    ],
    kategorie: "accounting",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: [],
    ziel: "/bestellungen",
  },
  {
    id: "cookie-banner",
    slug: "cookie-banner",
    name: "Cookie-Banner",
    kuerzel: "Ck",
    ton: "neutral",
    kurz: "Einwilligung für Analyse und Werbung im Shop – mit Präferenz-Center und Nachweis.",
    beschreibung: [
      "Cookie-Leiste und Präferenz-Center für deinen Shop: „Alle akzeptieren“ und „Optionale ablehnen“ gleichwertig, Kategorien einzeln wählbar, Widerruf jederzeit über „Cookie-Einstellungen“ im Fuß des Shops.",
      "Google (Analytics, Ads), Meta Pixel, Matomo, TikTok und Pinterest trägst du nur als Kennung ein; sie laden erst nach Einwilligung, Google mit Consent Mode v2. Sie stehen automatisch mit Cookies und Laufzeit im Präferenz-Center, und der Shop öffnet nur ihre Adressen. Jede Entscheidung wird mit gekürzter IP als Nachweis protokolliert, Export als CSV.",
      "Texte, Farben und Dienste passt du im Admin an – mit Live-Vorschau für Handy und Desktop und einem Baustein für deine Datenschutzerklärung. Der Banner erscheint erst, wenn du einen Dienst einträgst; ohne Tracking setzt der Shop keine Tracking-Cookies.",
    ],
    kategorie: "marketing",
    anbieter: "wawisys",
    wirktIn: ["admin", "shop"],
    status: "live",
    preis: "kostenlos",
    berechtigungen: [],
    ziel: "/einstellungen/cookie-banner",
  },
  {
    id: "chatgpt-ads",
    slug: "chatgpt-ads",
    name: "ChatGPT Ads",
    kuerzel: "AI",
    ton: "info",
    kurz: "Produktfeed für Kampagnen in ChatGPT und Bestellungen als Conversion messen – Pixel und Conversions API.",
    beschreibung: [
      "Produktfeed im OpenAI-Produktschema: Eine geheime Feed-Adresse trägst du in ChatGPT Ads unter Tools → Feeds → Hosted URL ein. Der Feed ist immer aktuell – Preise, Bestand und neue Artikel ohne Export.",
      "Conversions: Der OpenAI-Pixel misst Bestellungen als „order_created“ auf der Bestellbestätigung, die Conversions API meldet sie zusätzlich vom Server – mit derselben ID, damit nichts doppelt zählt. Kundendaten gehen nur gehasht raus.",
      "Pixel und Server-Events laufen nur mit Einwilligung über die App „Cookie-Banner“. Ein Testmodus prüft Events bei OpenAI, ohne sie zu zählen; ein Protokoll zeigt jede Übertragung.",
    ],
    kategorie: "marketing",
    anbieter: "wawisys",
    wirktIn: ["admin", "shop"],
    status: "live",
    preis: "kostenlos",
    berechtigungen: ["products:read", "orders:read"],
    ziel: "/einstellungen/chatgpt-ads",
    empfohlen: true,
  },
  {
    id: "bewertungen",
    slug: "bewertungen",
    name: "Bewertungen",
    kuerzel: "★",
    ton: "brand",
    kurz: "Produktbewertungen mit Sternen, Text und Fotos – mit „Verifizierter Kauf“ und Google-Sternen. Eingebaut unter Einstellungen → Bewertungen.",
    beschreibung: [
      "Fest eingebaut: Kunden bewerten Artikel auf der Produktseite, bestätigen per Mail und sind als „Verifizierter Kauf“ gekennzeichnet, wenn sie den Artikel gekauft haben.",
      "Sterne auf Produktseite und Kacheln, Verteilung als Filter, Kundenfotos, Sortierung, „Hilfreich?“ und Sterne in den Google-Suchergebnissen. Ohne fremdes Skript im Shop.",
    ],
    kategorie: "marketing",
    anbieter: "wawisys",
    wirktIn: ["admin", "shop"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: [],
    ziel: "/bewertungen",
  },
  {
    id: "rabattcodes",
    slug: "rabattcodes",
    name: "Rabattcodes",
    kuerzel: "%",
    ton: "danger",
    kurz: "Rabattcodes mit Prozent, Betrag oder Gratisversand, Laufzeit und Mindestbestellwert. Eingebaut unter Kunden → Rabattcodes.",
    beschreibung: [
      "Fest eingebaut: Codes unter Kunden → Rabattcodes anlegen, Kunden lösen sie im Warenkorb oder in der Kasse ein – oder per Link mit ?rabatt=CODE.",
      "Grenzen insgesamt und je Kunde, nur für die erste Bestellung, Zeitraum. Rechnung und Umsatzsteuer verrechnen den Rabatt je Steuersatz.",
    ],
    kategorie: "marketing",
    anbieter: "wawisys",
    wirktIn: ["admin", "shop"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: [],
    ziel: "/kunden/rabattcodes",
  },
  {
    id: "section-editor",
    slug: "section-editor",
    name: "Section-Editor",
    kuerzel: "Se",
    ton: "info",
    kurz: "Startseite und Seiten aus Abschnitten bauen: Banner, Kategorien, Bestseller, Text. Eingebaut unter Einstellungen → Shop gestalten.",
    beschreibung: [
      "Fest eingebaut: Abschnitte anordnen und bearbeiten, mit Vorschau am Handy und am Desktop. Auch Landingpages entstehen so.",
    ],
    kategorie: "shop",
    anbieter: "wawisys",
    wirktIn: ["shop"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: ["settings:write"],
    ziel: "/einstellungen/shop",
  },
  {
    id: "ebay",
    slug: "ebay",
    name: "eBay",
    kuerzel: "eB",
    ton: "info",
    kurz: "Artikel bei eBay.de einstellen, ein Bestand für alle Kanäle, Bestellungen automatisch. Eingebaut unter Einstellungen → Marktplätze.",
    beschreibung: [
      "Fest eingebaut: eBay-Konto verbinden, Artikel je Variante mit Kategorie und Merkmalen einstellen.",
      "Alle fünf Minuten gleicht wawisys Bestand und Preis ab, holt bezahlte Bestellungen und meldet den Versand mit Sendungsnummer an eBay.",
    ],
    kategorie: "channels",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: ["products:write", "stock:write", "orders:read", "orders:ship"],
    ziel: "/einstellungen/marktplaetze",
  },
  {
    id: "amazon",
    slug: "amazon",
    name: "Amazon",
    kuerzel: "Am",
    ton: "info",
    kurz: "Angebote zu Produkten bei Amazon.de, ein Bestand für alle Kanäle, Bestellungen automatisch. Eingebaut unter Einstellungen → Marktplätze.",
    beschreibung: [
      "Fest eingebaut: Amazon-Verkäuferkonto freigeben, Angebote per EAN an vorhandene Amazon-Produkte hängen.",
      "Alle fünf Minuten gleicht wawisys Bestand und Preis ab, holt bezahlte Bestellungen und meldet den Versand mit Sendungsnummer an Amazon.",
    ],
    kategorie: "channels",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: ["products:write", "stock:write", "orders:read", "orders:ship"],
    ziel: "/einstellungen/marktplaetze",
  },
  {
    id: "eigener-mailserver",
    slug: "eigener-mailserver",
    name: "Eigener Mailserver",
    kuerzel: "Ma",
    ton: "brand",
    kurz: "Newsletter und Angebotsmails über den SMTP deiner Domain, mit Prüfung von SPF, DKIM und DMARC. Eingebaut unter Einstellungen.",
    beschreibung: [
      "Fest eingebaut: SMTP-Zugang deines Postfachs eintragen (z. B. IONOS, Strato, Google Workspace), wawisys prüft Anmeldung, schickt dir eine Testmail und liest SPF, DKIM und DMARC deiner Domain.",
      "Danach gehen Newsletter und die Angebotsmail des KI Automat mit deinem Absender raus – gedrosselt auf die Mails je Stunde, die dein Postfach erlaubt.",
    ],
    kategorie: "marketing",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "builtin",
    preis: "kostenlos",
    berechtigungen: ["settings:write"],
    ziel: "/einstellungen/e-mail",
  },
  {
    id: "brevo",
    slug: "brevo",
    name: "Brevo",
    kuerzel: "Br",
    ton: "neutral",
    kurz: "Newsletter und Angebotsmails über Brevo versenden, Abonnenten abgleichen.",
    beschreibung: [
      "Angekündigt: für Shops, die schon mit Brevo arbeiten. Bis dahin geht der Versand über den eigenen Mailserver.",
    ],
    kategorie: "marketing",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "soon",
    preis: "folgt",
    berechtigungen: [],
  },
  {
    id: "cleverreach",
    slug: "cleverreach",
    name: "CleverReach",
    kuerzel: "Cr",
    ton: "neutral",
    kurz: "Newsletter-Abonnenten mit CleverReach abgleichen und Angebotsmails darüber senden.",
    beschreibung: [
      "Angekündigt: für Shops, die schon mit CleverReach arbeiten. Bis dahin geht der Versand über den eigenen Mailserver.",
    ],
    kategorie: "marketing",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "soon",
    preis: "folgt",
    berechtigungen: [],
  },
  {
    id: "mailchimp",
    slug: "mailchimp",
    name: "Mailchimp",
    kuerzel: "Mc",
    ton: "neutral",
    kurz: "Newsletter-Abonnenten mit Mailchimp abgleichen und Angebotsmails darüber senden.",
    beschreibung: [
      "Angekündigt: für Shops, die schon mit Mailchimp arbeiten. Bis dahin geht der Versand über den eigenen Mailserver.",
    ],
    kategorie: "marketing",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "soon",
    preis: "folgt",
    berechtigungen: [],
  },
  {
    id: "klaviyo",
    slug: "klaviyo",
    name: "Klaviyo",
    kuerzel: "Kl",
    ton: "neutral",
    kurz: "Abonnenten und Bestellungen an Klaviyo geben, Angebotsmails darüber senden.",
    beschreibung: [
      "Angekündigt: für Shops, die schon mit Klaviyo arbeiten. Bis dahin geht der Versand über den eigenen Mailserver.",
    ],
    kategorie: "marketing",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "soon",
    preis: "folgt",
    berechtigungen: [],
  },
  {
    id: "marktplaetze",
    slug: "marktplaetze",
    name: "Otto",
    kuerzel: "Ot",
    ton: "neutral",
    kurz: "Artikel und Bestand mit Otto abgleichen.",
    beschreibung: ["Ein Bestand für alle Kanäle – verkauft ist verkauft, egal wo."],
    kategorie: "channels",
    anbieter: "wawisys",
    wirktIn: ["admin"],
    status: "soon",
    preis: "folgt",
    berechtigungen: ["products:read", "stock:write"],
  },
];

/** Der geprüfte Katalog – ein Fehler hier bricht Build und Tests, nicht erst die Seite */
export const APPS: App[] = z.array(appSchema).parse(RAW);

export function findApp(slug: string): App | undefined {
  return APPS.find((app) => app.slug === slug);
}

export function priceLabel(app: App): string {
  return app.preis === "kostenlos" ? "Kostenlos" : "Preis folgt";
}

/** „lesen“ für :read, sonst „schreiben“ */
export function accessOf(permission: Permission): "lesen" | "schreiben" {
  return permission.endsWith(":read") ? "lesen" : "schreiben";
}
