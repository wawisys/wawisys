import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";

/*
 * Geheimnisse, die eine App später im Klartext braucht (Webhook-Signaturschlüssel, Schlüssel der
 * Zahlungsanbieter, OAuth-Client-Secrets), liegen verschlüsselt in der Datenbank: AES-256-GCM mit
 * einem Datenschlüssel, den HKDF-SHA256 aus einem Schlüssel von ENCRYPTION_KEYS ableitet. Ein
 * Datenbank-Abzug allein verrät sie nicht.
 *
 * Format (gleich in allen Projekten, SECURITY.md): v1:<keyId>:<base64url(nonce || daten || tag)>
 * - keyId: Kennung aus ENCRYPTION_KEYS ("k1:<base64 32 Byte>,k0:…", der erste verschlüsselt, alle
 *   entschlüsseln) – Rotation ohne Schemaänderung.
 * - Associated Data = Kontext „tabelle.spalte:tenantId“ (sealContext): ein Wert lässt sich nicht
 *   in eine andere Spalte oder zu einer anderen Firma kopieren.
 *
 * Nur noch gelesen (upgrade-secrets.ts stellt um):
 * - v1:<Fingerabdruck>:… – Schlüssel per HKDF aus AUTH_SECRET bzw. PAYMENT_SECRET (Zwischenstand
 *   dieses Audits)
 * - v1.<iv>.<tag>.<daten> – Schlüssel = SHA-256 über das Geheimnis, ohne Kontext (bis 11/2026)
 * - Better Auth (oauth_client.client_secret): Hex aus XChaCha20-Poly1305 mit SHA-256(AUTH_SECRET)
 */

const VERSION = "v1";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const HKDF_SALT = "wawisys:secret-box";
const KEY_ID = /^[a-z0-9]{1,8}$/;

/** Jede verschlüsselte Spalte; „payment“/„auth“ sagt, mit welchem Env-Geheimnis Altwerte vorliegen */
export const SEALED_FIELDS = {
  "payment_accounts.secret_encrypted": "payment",
  "payment_accounts.access_token_encrypted": "payment",
  "shipping_accounts.secret_encrypted": "payment",
  "chatgpt_ads_settings.api_key_encrypted": "auth",
  "import_sources.secret_encrypted": "auth",
  "webhook_endpoints.secret_encrypted": "auth",
  "marketplace_connections.refresh_token_encrypted": "auth",
  "mail_servers.password_encrypted": "auth",
  "custom_app_installations.session_secret_encrypted": "auth",
} as const;

export type SealedField = keyof typeof SEALED_FIELDS;

/** Associated Data eines Werts: Spalte + Firma */
export function sealContext(field: SealedField, tenantId: string): string {
  return `${field}:${tenantId}`;
}

/**
 * Kontext der OAuth-Client-Secrets. Better Auth reicht beim Verschlüsseln nur das Secret durch,
 * nicht die Client-ID – die Bindung gilt deshalb der Spalte, nicht der Zeile.
 */
export const OAUTH_CLIENT_SECRET_CONTEXT = "oauth_client.client_secret";

/** Schlüssel nach Kennung; `active` verschlüsselt, alle anderen nur noch zum Entschlüsseln */
export interface Keyring {
  active: string;
  keys: ReadonlyMap<string, Buffer>;
}

/** Schlüsselbund plus alte Env-Geheimnisse, mit denen Altwerte verschlüsselt sein können */
export interface SecretKeys {
  keyring: Keyring;
  legacy: readonly string[];
}

/** `k1:<base64 32 Byte>[,k0:…]` – erster Eintrag ist aktiv */
export function parseKeyring(spec: string): Keyring {
  const keys = new Map<string, Buffer>();
  let active: string | undefined;
  for (const entry of spec
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const at = entry.indexOf(":");
    const id = entry.slice(0, at);
    const key = Buffer.from(entry.slice(at + 1), "base64");
    if (at < 1 || !KEY_ID.test(id)) throw new Error("ENCRYPTION_KEYS: ungültige Kennung");
    if (key.length !== 32) throw new Error(`ENCRYPTION_KEYS: Schlüssel ${id} braucht 32 Byte`);
    if (keys.has(id)) throw new Error(`ENCRYPTION_KEYS: Kennung ${id} doppelt`);
    keys.set(id, key);
    active ??= id;
  }
  if (!active) throw new Error("ENCRYPTION_KEYS: kein Schlüssel");
  return { active, keys };
}

/** Nur lokal und in Tests: ein Schlüssel, per HKDF aus einem anderen Geheimnis abgeleitet */
export function derivedKeyring(secret: string): Keyring {
  const key = Buffer.from(hkdfSync("sha256", secret, HKDF_SALT, "dev-master:v1", 32));
  return { active: "dev", keys: new Map([["dev", key]]) };
}

/**
 * Schlüssel aus der Umgebung: ENCRYPTION_KEYS ist in Produktion Pflicht, sonst aus `devSecret`
 * (AUTH_SECRET) abgeleitet. `legacy` = Geheimnisse, mit denen Altwerte verschlüsselt sein können.
 */
export function loadSecretKeys(input: {
  encryptionKeys: string | undefined;
  production: boolean;
  devSecret: string;
  legacy: (string | undefined)[];
}): SecretKeys {
  const spec = input.encryptionKeys?.trim();
  if (!spec && input.production) throw new Error("ENCRYPTION_KEYS fehlt");
  return {
    keyring: spec ? parseKeyring(spec) : derivedKeyring(input.devSecret),
    legacy: [...new Set(input.legacy.filter((s): s is string => Boolean(s)))],
  };
}

function hkdf(secret: string | Buffer, info: string, length: number): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, HKDF_SALT, info, length));
}

function fieldKey(master: Buffer): Buffer {
  return hkdf(master, "fields:v1", 32);
}

/** Fingerabdruck eines Env-Geheimnisses – Kennung im Zwischenformat (nur lesen) */
function legacyKeyId(secret: string): string {
  return hkdf(secret, "key-id", 6).toString("base64url");
}

/** Liegt der Wert im aktuellen Format mit dem aktiven Schlüssel vor? */
export function isCurrent(sealed: string, keys: SecretKeys): boolean {
  return sealed.startsWith(`${VERSION}:${keys.keyring.active}:`);
}

export function seal(plain: string, keys: SecretKeys, context: string): string {
  const { active } = keys.keyring;
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", fieldKey(keys.keyring.keys.get(active)!), nonce, {
    authTagLength: TAG_BYTES,
  });
  cipher.setAAD(Buffer.from(context, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const payload = Buffer.concat([nonce, data, cipher.getAuthTag()]).toString("base64url");
  return `${VERSION}:${active}:${payload}`;
}

/** Entschlüsselt; wirft bei unbekanntem Schlüssel, falschem Kontext oder Manipulation */
export function open(sealed: string, keys: SecretKeys, context: string): string {
  if (!sealed.startsWith(`${VERSION}:`)) {
    for (const secret of keys.legacy) {
      try {
        return openDotted(sealed, secret);
      } catch {
        // nächstes Altgeheimnis
      }
    }
    throw new Error("Nicht lesbar");
  }
  const [, id, payload, ...rest] = sealed.split(":");
  if (!id || !payload || rest.length > 0) throw new Error("Unbekanntes Format");
  const master = keys.keyring.keys.get(id);
  if (master) return openGcm(payload, fieldKey(master), context);
  const secret = keys.legacy.find((s) => legacyKeyId(s) === id);
  if (secret) return openGcm(payload, hkdf(secret, "aes-256-gcm", 32), context);
  throw new Error("Unbekannter Schlüssel");
}

function openGcm(payload: string, key: Buffer, context: string): string {
  const raw = Buffer.from(payload, "base64url");
  if (raw.length < NONCE_BYTES + TAG_BYTES) throw new Error("Unbekanntes Format");
  const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, NONCE_BYTES), {
    authTagLength: TAG_BYTES,
  });
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(raw.subarray(raw.length - TAG_BYTES));
  return Buffer.concat([
    decipher.update(raw.subarray(NONCE_BYTES, raw.length - TAG_BYTES)),
    decipher.final(),
  ]).toString("utf8");
}

/** Altformat v1.<iv>.<tag>.<daten> */
function openDotted(sealed: string, secret: string): string {
  const [version, iv, tag, data, ...rest] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || !data || rest.length > 0)
    throw new Error("Unbekanntes Format");
  const key = createHash("sha256").update(`wawisys:secret-box:${secret}`).digest();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), {
    authTagLength: TAG_BYTES,
  });
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

/* ---- OAuth-Client-Secrets (@better-auth/oauth-provider) ---- */

export type StoredClientSecret = "sealed" | "better-auth" | "hashed" | "plain";

/**
 * Was steht in oauth_client.client_secret? Better Auth speichert je nach Einstellung Hex aus
 * XChaCha20-Poly1305 („encrypted“, hier bisher der Fall, weil `disableJwtPlugin`), base64url
 * (SHA-256) ohne Padding („hashed“, 43 Zeichen) – sonst wäre es Klartext.
 */
export function classifyClientSecret(stored: string): StoredClientSecret {
  if (stored.startsWith(`${VERSION}:`)) return "sealed";
  if (/^[0-9a-f]+$/.test(stored) && stored.length % 2 === 0 && stored.length >= 2 * (24 + 16 + 1))
    return "better-auth";
  if (/^[A-Za-z0-9_-]{43}$/.test(stored)) return "hashed";
  return "plain";
}

/** Better Auths symmetricEncrypt mit Zeichenketten-Geheimnis: managedNonce(XChaCha20-Poly1305) */
export function openBetterAuthSecret(stored: string, secret: string): string {
  const raw = Buffer.from(stored, "hex");
  const key = createHash("sha256").update(secret, "utf8").digest();
  const plain = xchacha20poly1305(key, raw.subarray(0, 24)).decrypt(raw.subarray(24));
  return Buffer.from(plain).toString("utf8");
}

/** Für Better Auths `storeClientSecret.decrypt`: aktuelles Format oder Better Auths Altformat */
export function openClientSecret(stored: string, keys: SecretKeys): string {
  if (classifyClientSecret(stored) !== "better-auth")
    return open(stored, keys, OAUTH_CLIENT_SECRET_CONTEXT);
  for (const secret of keys.legacy) {
    try {
      return openBetterAuthSecret(stored, secret);
    } catch {
      // nächstes Altgeheimnis
    }
  }
  throw new Error("Nicht lesbar");
}

/**
 * Schlüssel aus Umgebungsvariablen (Skripte, Admin, Storefront). Altgeheimnisse: PAYMENT_SECRET,
 * AUTH_SECRET und ihre *_PREVIOUS aus einem Wechsel.
 */
export function secretKeysFromEnv(
  e: Record<string, string | undefined>,
  devSecret: string,
): SecretKeys {
  return loadSecretKeys({
    encryptionKeys: e.ENCRYPTION_KEYS,
    production: e.NODE_ENV === "production" && e.NEXT_PHASE !== "phase-production-build",
    devSecret,
    legacy: [e.PAYMENT_SECRET, e.AUTH_SECRET, e.PAYMENT_SECRET_PREVIOUS, e.AUTH_SECRET_PREVIOUS],
  });
}
