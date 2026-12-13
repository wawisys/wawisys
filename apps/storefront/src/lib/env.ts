import { z } from "zod";
import { OFFICIAL_SOURCE_URL, sourceCodeUrl } from "@wawisys/ui/source-code";

const isProduction =
  process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build";

/** Wie in der Admin-App (apps/admin/src/lib/env.ts) */
export const DEV_SECRET = "lokal-nur-fuer-entwicklung-mindestens-32-zeichen";

/** k1:<base64 32 Byte>[,k0:…] */
const ENCRYPTION_KEYS_FORMAT =
  /^[a-z0-9]{1,8}:[A-Za-z0-9+/]{43}=(,[a-z0-9]{1,8}:[A-Za-z0-9+/]{43}=)*$/;

/** Umgebungsvariablen der Storefront. Vorlage: .env.example im Root. */
const schema = z.object({
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgres://wawisys_app:wawisys_app@localhost:5462/wawisys"),
  /** Shops liegen als Subdomain darunter: <slug>.wawisys.com, lokal <slug>.localhost */
  SHOPS_BASE_DOMAIN: z.string().min(1).default("localhost"),
  /** Gemeinsamer Speicher mit der Admin-App (Volume `storage`), nur lesend */
  STORAGE_DIR: z.string().min(1).default("../../storage"),
  /** Entschlüsselt die Schlüssel der Zahlungsanbieter; gleicher Wert wie in der Admin-App */
  PAYMENT_SECRET: isProduction
    ? z.string().min(32)
    : z.string().min(32).default("lokal-nur-fuer-entwicklung-mindestens-32-zeichen-zahlung"),
  /**
   * Feldverschlüsselung (secret-box, SECURITY.md): "k1:<base64 32 Byte>[,k0:…]", der erste ist
   * aktiv. In Produktion Pflicht (deploy/ensure-secrets.mjs erzeugt sie), lokal aus AUTH_SECRET
   * abgeleitet. Die Storefront bekommt AUTH_SECRET nicht; lokal gilt derselbe Platzhalter wie im Admin.
   */
  ENCRYPTION_KEYS: isProduction
    ? z.string().regex(ENCRYPTION_KEYS_FORMAT, "ENCRYPTION_KEYS: k1:<base64 32 Byte>[,k0:…]")
    : z.string().regex(ENCRYPTION_KEYS_FORMAT).optional(),
  /** Admin-App: „Vorschau beenden“ führt zurück zu Shop gestalten */
  APP_URL: z.url().default("http://localhost:3100"),
  /**
   * Quellcode dieser Installation (AGPL-3.0 § 13): Link „Quellcode“ in Verwaltung und Shops. Wer
   * wawisys verändert und betreibt, trägt hier sein eigenes Repo ein. Leer blendet den Link aus
   * (wawisys Cloud, solange das Repo privat ist – die Rechteinhaberin bindet § 13 nicht).
   */
  SOURCE_URL: z.union([z.literal(""), z.url()]).default(OFFICIAL_SOURCE_URL),
  /** Nur für Tests gegen nachgebaute Server: Stripe und PayPal der Händler (Zahlarten im Shop) */
  STRIPE_API_URL: z.url().default("https://api.stripe.com"),
  PAYPAL_MERCHANT_LIVE_URL: z.url().default("https://api-m.paypal.com"),
  PAYPAL_MERCHANT_SANDBOX_URL: z.url().default("https://api-m.sandbox.paypal.com"),
  /** Nur für Tests gegen einen nachgebauten Mollie-Server */
  MOLLIE_API_URL: z.url().default("https://api.mollie.com/v2"),
  /** Mollie Connect (Punkt 44): Zugriffs-Tokens der verbundenen Händler erneuern */
  MOLLIE_CLIENT_ID: z.string().optional(),
  MOLLIE_CLIENT_SECRET: z.string().optional(),
  MOLLIE_OAUTH_URL: z.url().default("https://api.mollie.com/oauth2"),
});

export const env = schema.parse(process.env);

/** Ziel des Links „Quellcode“ oder null (ausgeblendet); GIT_SHA setzt das Dockerfile */
export const SOURCE_CODE_URL = sourceCodeUrl(env.SOURCE_URL, process.env.GIT_SHA);
