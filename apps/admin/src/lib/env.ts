import { z } from "zod";
import { OFFICIAL_SOURCE_URL, sourceCodeUrl, versionLabel } from "@wawisys/ui/source-code";

/*
 * Umgebungsvariablen der Admin-App, einmal beim Start geprüft. Vorlage: .env.example im Root.
 * Lokale Vorgaben passen zu docker-compose.yml; in Produktion sind Geheimnisse Pflicht.
 */
const isProduction =
  process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build";

export const DEV_SECRET = "lokal-nur-fuer-entwicklung-mindestens-32-zeichen";

/** k1:<base64 32 Byte>[,k0:…] */
const ENCRYPTION_KEYS_FORMAT =
  /^[a-z0-9]{1,8}:[A-Za-z0-9+/]{43}=(,[a-z0-9]{1,8}:[A-Za-z0-9+/]{43}=)*$/;

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url().default("http://localhost:3100"),
  /** Basis der Shop-Adressen; der Slug kommt als Subdomain davor (live: https://wawisys.com). */
  SHOPS_BASE_URL: z.url().default("http://localhost:3101"),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgres://wawisys_app:wawisys_app@localhost:5462/wawisys"),
  AUTH_SECRET: isProduction ? z.string().min(32) : z.string().min(32).default(DEV_SECRET),
  /** Verschlüsselt die Schlüssel der Zahlungsanbieter; gleicher Wert in der Storefront */
  PAYMENT_SECRET: isProduction
    ? z.string().min(32)
    : z.string().min(32).default(`${DEV_SECRET}-zahlung`),
  /**
   * Feldverschlüsselung (secret-box, SECURITY.md): "k1:<base64 32 Byte>[,k0:…]", der erste ist
   * aktiv. In Produktion Pflicht (deploy/ensure-secrets.mjs erzeugt sie), lokal aus AUTH_SECRET
   * abgeleitet. Gleicher Wert in Admin und Storefront.
   */
  ENCRYPTION_KEYS: isProduction
    ? z.string().regex(ENCRYPTION_KEYS_FORMAT, "ENCRYPTION_KEYS: k1:<base64 32 Byte>[,k0:…]")
    : z.string().regex(ENCRYPTION_KEYS_FORMAT).optional(),
  /** Nur für Tests gegen nachgebaute Server: Stripe und PayPal der Händler (Zahlarten im Shop) */
  STRIPE_API_URL: z.url().default("https://api.stripe.com"),
  PAYPAL_MERCHANT_LIVE_URL: z.url().default("https://api-m.paypal.com"),
  PAYPAL_MERCHANT_SANDBOX_URL: z.url().default("https://api-m.sandbox.paypal.com"),
  /** Nur für Tests gegen einen nachgebauten Mollie-Server */
  MOLLIE_API_URL: z.url().default("https://api.mollie.com/v2"),
  /** Mollie Connect (ENTSCHEIDUNGEN.md, Punkt 44): OAuth-App „wawisys“ im Partnerkonto */
  MOLLIE_CLIENT_ID: z.string().optional(),
  MOLLIE_CLIENT_SECRET: z.string().optional(),
  MOLLIE_OAUTH_URL: z.url().default("https://api.mollie.com/oauth2"),
  MOLLIE_AUTHORIZE_URL: z.url().default("https://my.mollie.com/oauth2/authorize"),
  /**
   * Betreiber-Bereich /betrieb (Sprint B): E-Mail-Adressen mit Komma getrennt. Leer = niemand.
   */
  OPERATOR_EMAILS: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ),
  /**
   * eBay (Phase N, docs/MARKTPLAETZE.md): Schlüsselsatz der App „wawisys“ im eBay Developers
   * Program, RuName mit der Rücksprung-Adresse /api/ebay/verbinden und das Prüfwort (32–80
   * Zeichen) für den Pflicht-Endpunkt /api/ebay/konto-loeschung. Ohne Schlüssel kein eBay.
   */
  EBAY_CLIENT_ID: z.string().optional(),
  EBAY_CLIENT_SECRET: z.string().optional(),
  EBAY_RUNAME: z.string().optional(),
  EBAY_ENVIRONMENT: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.enum(["production", "sandbox"]).default("production"),
  ),
  EBAY_VERIFICATION_TOKEN: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^[A-Za-z0-9_-]{32,80}$/, "EBAY_VERIFICATION_TOKEN: 32–80 Zeichen A–Z, 0–9, _ und -")
      .optional(),
  ),
  /**
   * Amazon (Phase N5–N7, docs/MARKTPLAETZE.md): App „wawisys“ im Solution Provider Portal –
   * Application ID für die Zustimmungsseite und LWA-Zugang. Anmelde-Adresse /api/amazon/anmelden,
   * Rücksprung-Adresse /api/amazon/verbinden. AMAZON_APP_DRAFT=true, solange die App im Entwurf ist
   * (Freigabe mit version=beta). Ohne Schlüssel kein Amazon.
   */
  AMAZON_APP_ID: z.string().optional(),
  AMAZON_CLIENT_ID: z.string().optional(),
  AMAZON_CLIENT_SECRET: z.string().optional(),
  AMAZON_APP_DRAFT: z.preprocess((v) => (v === "" ? undefined : v), z.stringbool().default(false)),
  /**
   * OTTO (Phase N8–N10, docs/MARKTPLAETZE.md): App „wawisys“ in OTTO Partner Connect (OTTO Market
   * Apps). Installationslink aus den App-Details, Post-Installation-Redirect /api/otto/anmelden,
   * Authorization Callback /api/otto/verbinden. Ohne Schlüssel kein OTTO.
   */
  OTTO_APP_ID: z.string().optional(),
  OTTO_CLIENT_ID: z.string().optional(),
  OTTO_CLIENT_SECRET: z.string().optional(),
  OTTO_INSTALL_URL: z.preprocess((v) => (v === "" ? undefined : v), z.url().optional()),
  OTTO_ENVIRONMENT: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.enum(["production", "sandbox"]).default("production"),
  ),
  /**
   * DHL direkt (P1b): App „wawisys“ auf developer.dhl.com (Parcel DE Shipping). Ohne Schlüssel ist
   * DHL direkt im Admin nicht verfügbar. Sandbox und Betrieb nutzen denselben Schlüssel.
   */
  /**
   * KI-Gateway (KI Automat Sprint 3, wie emuchat): schreibt Texte, nie Entscheidungen. Ohne beides
   * nutzt der Automat den festen Standardtext. Token nur in deploy/.env.
   */
  AI_GATEWAY_URL: z.preprocess((v) => (v === "" ? undefined : v), z.url().optional()),
  AI_GATEWAY_TOKEN: z.preprocess((v) => (v === "" ? undefined : v), z.string().min(16).optional()),
  /** Aufgabe (Modell) am Gateway für Werbetexte auf Deutsch */
  AI_GATEWAY_TASK: z.string().default("german"),
  DHL_API_KEY: z.string().optional(),
  DHL_API_SECRET: z.string().optional(),
  DHL_API_URL: z.url().default("https://api-eu.dhl.com/parcel/de"),
  DHL_SANDBOX_URL: z.url().default("https://api-sandbox.dhl.com/parcel/de"),
  /** Sendungsverfolgung (Shipment Tracking – Unified), gleicher App-Schlüssel */
  DHL_TRACKING_URL: z.url().default("https://api-eu.dhl.com/track/shipments"),
  /** Höchstens so viele Abfragen je Stunde – DHL erlaubt anfangs 250 am Tag */
  DHL_TRACKING_PER_HOUR: z.coerce.number().int().min(0).max(1000).default(10),
  /** Nur für Tests gegen einen nachgebauten Sendcloud-Server (Versandetiketten, P1) */
  SENDCLOUD_API_URL: z.url().default("https://panel.sendcloud.sc/api/v3"),
  /** Nur für Tests: nachgebauter Shopify-Server statt https://<shop>.myshopify.com (auch Bilder) */
  SHOPIFY_TEST_URL: z.url().optional(),
  /** Nur für Tests: nachgebauter WooCommerce-Shop (ohne SSRF-Prüfung, auch Bilder) */
  WOOCOMMERCE_TEST_URL: z.url().optional(),
  /** Nur für Tests: nachgebaute Shopware-Instanz (ohne SSRF-Prüfung, auch Bilder) */
  SHOPWARE_TEST_URL: z.url().optional(),
  /** Nur für Tests: nachgebaute weclapp-Instanz statt https://<firma>.weclapp.com */
  WECLAPP_TEST_URL: z.url().optional(),
  /** Nur für Tests: nachgebauter eBay-Server für Anmeldung und alle APIs (e2e/ebay.spec.ts) */
  EBAY_TEST_URL: z.url().optional(),
  /** Nur für Tests: nachgebauter Amazon-Server für Freigabe, Tokens und SP-API (e2e/amazon.spec.ts) */
  AMAZON_TEST_URL: z.url().optional(),
  /** Nur für Tests: nachgebauter OTTO-Server für Installation, Anmeldung und API (e2e/otto.spec.ts) */
  OTTO_TEST_URL: z.url().optional(),
  /** Nur für Tests: nachgebautes plentyONE-System (ohne SSRF-Prüfung, auch Bilder) */
  PLENTY_TEST_URL: z.url().optional(),
  /** Nur für Tests: nachgebaute Billbee-API statt https://api.billbee.io/api/v1 */
  BILLBEE_TEST_URL: z.url().optional(),
  /** Entwicklerschlüssel von wawisys bei Billbee (X-Billbee-Api-Key); ohne ist Billbee aus */
  BILLBEE_API_KEY: z.string().optional(),
  /**
   * PayPal – Abrechnung der Tarife (Phase T, ENTSCHEIDUNGEN.md, Punkt 33). Ohne Angabe die
   * Sandbox, damit ein vergessener Wert nie echtes Geld bewegt. Pläne und Webhook legt
   * `pnpm --filter @wawisys/admin paypal:einrichten` an; ohne Zugang und Pläne bleibt Einstellungen → Abo-Tarif zu.
   */
  PAYPAL_MODE: z.enum(["sandbox", "live"]).default("sandbox"),
  PAYPAL_CLIENT_ID: z.string().optional(),
  PAYPAL_CLIENT_SECRET: z.string().optional(),
  PAYPAL_PLAN_MONTHLY: z.string().optional(),
  PAYPAL_PLAN_YEARLY: z.string().optional(),
  PAYPAL_WEBHOOK_ID: z.string().optional(),
  /** Nur für Tests: nachgebaute PayPal-API */
  PAYPAL_TEST_URL: z.url().optional(),
  SMTP_HOST: z.string().min(1).default("localhost"),
  SMTP_PORT: z.coerce.number().int().positive().default(1027),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  /** Eigener SMTP-Zugang nur für Newsletter (W4); leer = normaler Zugang */
  NEWSLETTER_SMTP_HOST: z.string().optional(),
  NEWSLETTER_SMTP_PORT: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().positive().optional(),
  ),
  NEWSLETTER_SMTP_USER: z.string().optional(),
  NEWSLETTER_SMTP_PASSWORD: z.string().optional(),
  /**
   * Werbemails (Angebotsmail) außerhalb der Produktion nur an diese Testadressen: Adressen oder
   * „@domain“, durch Komma getrennt; leer = an niemanden
   */
  MAIL_ALLOWLIST: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((e) => e.trim())
        .filter(Boolean),
    ),
  /** Höchstens so viele Newsletter-Mails pro Minute, für alle Firmen zusammen */
  NEWSLETTER_PER_MINUTE: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().min(1).max(1000).default(20),
  ),
  MAIL_FROM: z.string().min(1).default("wawisys <no-reply@wawisys.com>"),
  /**
   * Subdomains der Shops bei mittwald anlegen (src/lib/shop-domains.ts). Ohne Token aus – lokal
   * gibt es nichts anzulegen. Projekt und Container sind keine Geheimnisse (deploy/compose).
   */
  MITTWALD_API_TOKEN: z.string().optional(),
  MITTWALD_PROJECT_ID: z.string().optional(),
  MITTWALD_STOREFRONT_CONTAINER_ID: z.string().optional(),
  /**
   * IPv4, auf die die A-Records der Händler-Domains zeigen. Standard: Ingress von mittwald
   * (wawisys Cloud). Selbst gehostet Pflicht – die öffentliche IP des eigenen Servers.
   */
  SHOP_INGRESS_IP: z.ipv4().default("45.144.186.31"),
  /**
   * Selbst gehostet (docs/SELBST-HOSTEN.md): neue Firmen ohne Tarif und Grenzen, keine AGB/AVV des
   * Cloud-Betreibers, Zertifikate für Händler-Domains holt der eigene Reverse-Proxy.
   */
  SELF_HOSTED: z.stringbool().default(false),
  /** Neue Firmen dürfen sich registrieren. Selbst gehostet nach dem ersten Konto auf false. */
  SIGNUP_ENABLED: z.stringbool().default(true),
  /**
   * Quellcode dieser Installation (AGPL-3.0 § 13): Link „Quellcode“ in Verwaltung und Shops. Wer
   * wawisys verändert und betreibt, trägt hier sein eigenes Repo ein. Leer blendet den Link aus
   * (wawisys Cloud, solange das Repo privat ist – die Rechteinhaberin bindet § 13 nicht).
   */
  SOURCE_URL: z.union([z.literal(""), z.url()]).default(OFFICIAL_SOURCE_URL),
  /** Ablage für Uploads (Logos, später Produktbilder) */
  STORAGE_DIR: z.string().min(1).default("../../storage"),
});

export const env = schema.parse(process.env);

/** Ziel des Links „Quellcode“ oder null (ausgeblendet); GIT_SHA setzt das Dockerfile */
export const SOURCE_CODE_URL = sourceCodeUrl(env.SOURCE_URL, process.env.GIT_SHA);

/** Laufender Stand für „Mehr“, z. B. „wawisys v0.1.3 (Commit 3b9abe2)“; APP_VERSION setzt die CI bei Releases */
export const VERSION_LABEL = versionLabel(process.env.APP_VERSION, process.env.GIT_SHA);

if (env.SELF_HOSTED && !process.env.SHOP_INGRESS_IP) {
  throw new Error(
    "SHOP_INGRESS_IP fehlt: Selbst gehostet muss die öffentliche IPv4 des eigenen Servers gesetzt sein.",
  );
}
