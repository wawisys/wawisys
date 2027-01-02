import path from "node:path";

/* Gemeinsame Werte der Browsertests (Verwaltung auf 3100, Shop im Pfad-Modus auf 3101) */

export const ADMIN = "http://localhost:3100";
export const SHOP = "http://localhost:3101/s/demo";
/** Mailpit-API: lokal kommen alle Mails per SMTP an localhost:1027, die API liegt auf 8027 */
export const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8027";

/** Nachgebaute weclapp-API (archiv.spec.ts); der Admin bekommt sie als WECLAPP_TEST_URL */
export const WECLAPP_FAKE = "http://localhost:3198";

export const E2E_PASSWORD = "e2e-passwort-123";

export interface E2eProduct {
  slug: string;
  title: string;
  sku: string;
  price: number;
  stock: number;
  /** Abo-Plan der Demo-Daten, den der Artikel bekommt */
  plan?: string;
  membersOnly?: boolean;
  /** EAN der Variante, z. B. für die Suche bei Amazon */
  ean?: string;
  /** Größen als Varianten (Option „Größe“, SKU je Größe mit Endung -S, -XL …) */
  sizes?: readonly string[];
}

/** Testartikel im Demo-Shop (auch im Abo „Jeden Monat“), legt global-setup.ts an */
export const E2E_PRODUCT = {
  slug: "e2e-testartikel",
  title: "E2E Testartikel",
  sku: "E2E-TEST-1",
  price: 2000,
  stock: 100,
  plan: "Jeden Monat",
} as const satisfies E2eProduct;

/** Artikel nur für Mitglieder des Plans „Club monatlich“ (15 % Mitgliederrabatt) */
export const E2E_MEMBER_PRODUCT = {
  slug: "e2e-mitgliederartikel",
  title: "E2E Mitgliederartikel",
  sku: "E2E-MITGLIED-1",
  price: 2000,
  stock: 10,
  membersOnly: true,
} as const satisfies E2eProduct;

/** Set (Phase J, sets.spec.ts): zwei Inhalte und der Artikel, der im Test zum Set wird */
export const E2E_SET_PARTS = [
  { slug: "e2e-set-zange", title: "E2E Grillzange", sku: "E2E-ZANGE", price: 1500, stock: 5 },
  { slug: "e2e-set-gewuerz", title: "E2E Grillgewürz", sku: "E2E-GEWUERZ", price: 500, stock: 7 },
] as const satisfies readonly E2eProduct[];
export const E2E_SET = {
  slug: "e2e-grillset",
  title: "E2E Grillset",
  sku: "E2E-GRILLSET",
  price: 2290,
  stock: 0,
} as const satisfies E2eProduct;
/** Set mit Varianten (Sprint J3, sets.spec.ts): Größen S und XL, jede mit eigenem Inhalt */
export const E2E_SET_SIZES = {
  slug: "e2e-variantenset",
  title: "E2E Variantenset",
  sku: "E2E-VSET",
  price: 2990,
  stock: 0,
  sizes: ["S", "XL"],
} as const satisfies E2eProduct;

/** Fertigung (fertigung.spec.ts): Geschenkkorb = 1 Tasse + 2 Kaffee, im Test vorproduziert */
export const E2E_ASSEMBLY_PARTS = [
  { slug: "e2e-fert-tasse", title: "E2E Korbtasse", sku: "E2E-FERT-TASSE", price: 900, stock: 5 },
  {
    slug: "e2e-fert-kaffee",
    title: "E2E Korbkaffee",
    sku: "E2E-FERT-KAFFEE",
    price: 700,
    stock: 7,
  },
] as const satisfies readonly E2eProduct[];
export const E2E_ASSEMBLY = {
  slug: "e2e-geschenkkorb",
  title: "E2E Geschenkkorb",
  sku: "E2E-FERT-KORB",
  price: 2990,
  stock: 0,
} as const satisfies E2eProduct;

/** Einkauf (Phase K, einkauf.spec.ts): 2 Stück da, im Test Mindestbestand 5 → Vorschlag 8 */
export const E2E_PURCHASE = {
  slug: "e2e-einkauf-kaffee",
  title: "E2E Einkaufskaffee",
  sku: "E2E-EK-KAFFEE",
  price: 900,
  stock: 2,
} as const satisfies E2eProduct;
export const E2E_SUPPLIER = "E2E Rösterei";

/** Nachbestellen (M21, nachbestellen.spec.ts): je Projekt ein Artikel, Bestand 2 */
export const E2E_REORDER = {
  mobil: {
    slug: "e2e-nachbestellen-mobil",
    title: "E2E Nachbestellen mobil",
    sku: "E2E-NB-MOBIL",
    price: 900,
    stock: 2,
  },
  desktop: {
    slug: "e2e-nachbestellen-desktop",
    title: "E2E Nachbestellen desktop",
    sku: "E2E-NB-DESKTOP",
    price: 900,
    stock: 2,
  },
} as const;

/** Lagerplatz und Chargen (Phase M, lager-chargen.spec.ts): ohne Startbestand */
export const E2E_BATCH_PRODUCT = {
  slug: "e2e-chargenartikel",
  title: "E2E Chargenkaffee",
  sku: "E2E-CHARGE-1",
  price: 1200,
  stock: 0,
} as const satisfies E2eProduct;

/**
 * Angebot je Charge (KI Automat Sprint 2, angebot-charge.spec.ts): ohne Startbestand, global-setup
 * bucht zwei Chargen ein – eine mit MHD in 40 Tagen fürs Angebot, eine frische
 */
export const E2E_OFFER_PRODUCT = {
  slug: "e2e-angebotskekse",
  title: "E2E Angebotskekse",
  sku: "E2E-ANGEBOT-1",
  price: 349,
  stock: 0,
} as const satisfies E2eProduct;

export const E2E_OFFER_BATCHES = [
  { number: "E2E-ANG-KURZ", quantity: 5, days: 40 },
  { number: "E2E-ANG-FRISCH", quantity: 10, days: 200 },
] as const;

/**
 * KI Automat (Sprint 3, automat.spec.ts): teure Charge mit 50 Stück und MHD in 45 Tagen, mit Bild –
 * der Testlauf wählt sie, weil sie den meisten Warenwert hat
 */
export const E2E_AUTOMAT_PRODUCT = {
  slug: "e2e-automatenkekse",
  title: "E2E Automatenkekse",
  sku: "E2E-AUTOMAT-1",
  price: 99900,
  stock: 0,
} as const satisfies E2eProduct;

export const E2E_AUTOMAT_BATCHES = [{ number: "E2E-AUTO-1", quantity: 50, days: 45 }] as const;

/**
 * Preisvorschläge (KI Automat Sprint 8, automat-preise.spec.ts): 50 Stück, 4,99 €, nie verkauft –
 * der Test gibt EK 2,00 € und datiert den Bestand 200 Tage zurück → Vorschlag 4,69 €
 */
export const E2E_PRICE_PRODUCT = {
  slug: "e2e-preisartikel",
  title: "E2E Preisartikel",
  sku: "E2E-PREIS-1",
  price: 499,
  stock: 50,
} as const satisfies E2eProduct;

/** eBay (Phase N, ebay.spec.ts): eigener Artikel, damit andere Tests den Bestand nicht ändern */
export const E2E_EBAY_PRODUCT = {
  slug: "e2e-ebayartikel",
  title: "E2E eBay-Kaffee",
  sku: "E2E-EBAY-1",
  price: 1200,
  stock: 5,
} as const satisfies E2eProduct;

/** eBay-Variantengruppe (ebay.spec.ts): neu als Gruppe, L bleibt außen vor */
export const E2E_EBAY_SHIRT = {
  slug: "e2e-ebayshirt",
  title: "E2E eBay-Shirt",
  sku: "E2E-EBAY-SHIRT",
  price: 1900,
  stock: 4,
  sizes: ["S", "M", "L"],
} as const satisfies E2eProduct;
/** eBay: laufen als Einzelangebote und werden als Gruppe neu eingestellt */
export const E2E_EBAY_OLD = {
  slug: "e2e-ebayalt",
  title: "E2E eBay-Mütze",
  sku: "E2E-EBAY-OLD",
  price: 1500,
  stock: 3,
  sizes: ["S", "M"],
} as const satisfies E2eProduct;

/** Mail „Wieder da“ (Sprint C15, wieder-da.spec.ts): ausverkauft */
export const E2E_RESTOCK_PRODUCT = {
  slug: "e2e-wieder-da",
  title: "E2E Wanderschuh",
  sku: "E2E-WIEDERDA",
  price: 4900,
  stock: 0,
  // Je Browser-Projekt eine Größe, damit der Wareneingang den anderen Lauf nicht stört
  sizes: ["S", "XL"],
} as const satisfies E2eProduct;

/** Staffelpreise (Sprint C14, staffelpreise.spec.ts): eigener Artikel, damit andere Preise bleiben */
export const E2E_TIER_PRODUCT = {
  slug: "e2e-staffelartikel",
  title: "E2E Staffelkaffee",
  sku: "E2E-STAFFEL-1",
  price: 1000,
  stock: 50,
} as const satisfies E2eProduct;

/** Grundpreis (KI Automat Sprint 1, grundpreis.spec.ts): eigener Artikel, Inhalt setzt der Test */
export const E2E_UNIT_PRICE_PRODUCT = {
  slug: "e2e-butterkekse",
  title: "E2E Butterkekse",
  sku: "E2E-KEKS-1",
  price: 299,
  stock: 20,
} as const satisfies E2eProduct;

/** Befristeter Rabatt (Sprint M19, befristeter-rabatt.spec.ts): eigener Artikel mit Bild */
export const E2E_SALE_PRODUCT = {
  slug: "e2e-gartenschere",
  title: "E2E Gartenschere",
  sku: "E2E-RABATT-1",
  price: 2000,
  stock: 10,
} as const satisfies E2eProduct;

/** Zweiter Artikel der Rabattaktion (Sprint M20, rabattaktion.spec.ts), zusammen mit dem oben */
export const E2E_PROMOTION_PRODUCT = {
  slug: "e2e-gartenhandschuh",
  title: "E2E Gartenhandschuh",
  sku: "E2E-RABATT-2",
  price: 1000,
  stock: 10,
} as const satisfies E2eProduct;

/** Nachgebauter eBay-Server (ebay.spec.ts); der Admin bekommt ihn als EBAY_TEST_URL */
export const EBAY_FAKE = "http://localhost:3197";

/** Testartikel für Amazon (amazon.spec.ts) – mit EAN, über die der Nachbau das Produkt findet */
export const E2E_AMAZON_PRODUCT = {
  slug: "e2e-amazonartikel",
  title: "E2E Amazon-Tee",
  sku: "E2E-AMZ-1",
  price: 1500,
  stock: 4,
  ean: "4006381333931",
} as const satisfies E2eProduct;

/** Nachgebauter Amazon-Server (amazon.spec.ts); der Admin bekommt ihn als AMAZON_TEST_URL */
export const AMAZON_FAKE = "http://localhost:3198";

/** Testartikel für OTTO (otto.spec.ts) – mit EAN und Bild, beides verlangt OTTO */
export const E2E_OTTO_PRODUCT = {
  slug: "e2e-ottoartikel",
  title: "E2E OTTO-Kaffee",
  sku: "E2E-OTTO-1",
  price: 1290,
  stock: 6,
  ean: "4012345000016",
} as const satisfies E2eProduct;

/** Testartikel für Blöcke von Apps im Shop (app-block.spec.ts) */
export const E2E_BLOCK_PRODUCT = {
  slug: "e2e-blockartikel",
  title: "E2E Block-Hemd",
  sku: "E2E-BLOCK-1",
  price: 2990,
  stock: 5,
} as const satisfies E2eProduct;

/** Nachgebauter OTTO-Server (otto.spec.ts); der Admin bekommt ihn als OTTO_TEST_URL */
export const OTTO_FAKE = "http://localhost:3196";

/** Betreiber: muss in OPERATOR_EMAILS der Verwaltung stehen (playwright.config.ts setzt das) */
export const OPERATOR = {
  email: "e2e-betreiber@wawisys.test",
  name: "E2E Betreiber",
  company: "E2E Betrieb GmbH",
  slug: "e2e-betrieb",
} as const;

/** Firma, die der Betreiber sperrt und wieder entsperrt */
export const TESTFIRMA = {
  email: "e2e-testfirma@wawisys.test",
  name: "E2E Testfirma",
  company: "E2E Testfirma GmbH",
  slug: "e2e-testfirma",
} as const;

export const AUTH_DIR = path.join(import.meta.dirname, ".auth");
export const STATE = {
  demo: path.join(AUTH_DIR, "demo.json"),
  operator: path.join(AUTH_DIR, "betreiber.json"),
  testfirma: path.join(AUTH_DIR, "testfirma.json"),
} as const;

/** Eigener Mailserver im Test: Mailpit (lokal ohne Anmeldung), Absender auf einer Test-Domain */
export const E2E_MAIL_SERVER = {
  host: "localhost",
  port: 1027,
  username: "e2e",
  password: "e2e-mailpit",
  fromName: "E2E Kekshaus",
  fromAddress: "e2e-angebote@example.com",
  dkimSelector: "e2e",
} as const;

/** Test-Abonnenten der Angebotsmail: eigene Domain (.local – nicht als unzustellbar gesperrt) */
export const E2E_MAIL_ALLOWLIST = "@angebot.e2e.local";
