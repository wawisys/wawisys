import { secretKeysFromEnv, type SecretKeys } from "@wawisys/db";
import { DEV_SECRET, env } from "./env";

/*
 * Schlüssel der Feldverschlüsselung (packages/db/src/secret-box.ts): ENCRYPTION_KEYS wie im Admin.
 * Lokal aus demselben Platzhalter abgeleitet wie im Admin; Altwerte mit PAYMENT_SECRET lesbar.
 */
let cached: SecretKeys | undefined;

export function secretKeys(): SecretKeys {
  cached ??= secretKeysFromEnv(
    { ...process.env, ENCRYPTION_KEYS: env.ENCRYPTION_KEYS, PAYMENT_SECRET: env.PAYMENT_SECRET },
    process.env.AUTH_SECRET ?? DEV_SECRET,
  );
  return cached;
}
