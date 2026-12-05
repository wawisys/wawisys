import {
  open as openWith,
  openClientSecret,
  OAUTH_CLIENT_SECRET_CONTEXT,
  seal as sealWith,
  sealContext,
  secretKeysFromEnv,
  type SealedField,
  type SecretKeys,
} from "@wawisys/db";
import { env } from "./env";

/*
 * Verschlüsselte Spalten (Verfahren und Format in packages/db/src/secret-box.ts): Schlüssel aus
 * ENCRYPTION_KEYS, Kontext = Spalte + Firma. Altwerte (mit AUTH_SECRET bzw. PAYMENT_SECRET
 * verschlüsselt) bleiben lesbar, bis upgrade-secrets.js sie umgestellt hat.
 */

let cached: SecretKeys | undefined;

export function secretKeys(): SecretKeys {
  cached ??= secretKeysFromEnv(
    {
      ...process.env,
      ENCRYPTION_KEYS: env.ENCRYPTION_KEYS,
      AUTH_SECRET: env.AUTH_SECRET,
      PAYMENT_SECRET: env.PAYMENT_SECRET,
    },
    env.AUTH_SECRET,
  );
  return cached;
}

export function seal(plain: string, field: SealedField, tenantId: string): string {
  return sealWith(plain, secretKeys(), sealContext(field, tenantId));
}

export function open(sealed: string, field: SealedField, tenantId: string): string {
  return openWith(sealed, secretKeys(), sealContext(field, tenantId));
}

/** OAuth-Client-Secrets für Better Auth (`storeClientSecret`) */
export const clientSecretStorage = {
  encrypt: (clientSecret: string) =>
    Promise.resolve(sealWith(clientSecret, secretKeys(), OAUTH_CLIENT_SECRET_CONTEXT)),
  decrypt: (stored: string) => Promise.resolve(openClientSecret(stored, secretKeys())),
};
