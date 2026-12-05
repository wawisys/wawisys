import { createDb } from "./client.js";
import { rekeyOAuthClientSecrets, rekeySecrets } from "./rekey.js";
import { secretKeysFromEnv } from "./secret-box.js";

/*
 * Verschlüsselte Geheimnisse auf den aktiven Schlüssel von ENCRYPTION_KEYS bringen (secret-box.ts):
 * Altformat v1.<iv>.<tag>.<daten>, Werte mit HKDF aus AUTH_SECRET/PAYMENT_SECRET, ältere Schlüssel
 * aus ENCRYPTION_KEYS und oauth_client.client_secret (bisher von Better Auth mit AUTH_SECRET
 * verschlüsselt; ein Hash bleibt stehen). Idempotent, Compare-and-Swap. Gelesen werden die
 * Altformate weiterhin – erst danach schützt der neue Schlüssel aber auch die alten Werte, und erst
 * danach dürfen AUTH_SECRET bzw. PAYMENT_SECRET ohne *_PREVIOUS gewechselt werden.
 *
 * Vorher ein Backup (pg_dump) ziehen. Im Admin-Container (hat alle Variablen):
 *   node /migrate/dist/upgrade-secrets.js --dry-run
 *   node /migrate/dist/upgrade-secrets.js            (schreibt)
 * Exit 1, wenn etwas unlesbar ist. Zurück: Backup einspielen.
 */

const dryRun = process.argv.includes("--dry-run");
const url = process.env.MIGRATION_DATABASE_URL;
if (!url) {
  console.error("MIGRATION_DATABASE_URL fehlt (Besitzer-Rolle).");
  process.exit(1);
}
if (!process.env.AUTH_SECRET || !process.env.PAYMENT_SECRET) {
  console.error("AUTH_SECRET und PAYMENT_SECRET werden zum Lesen der Altwerte gebraucht.");
  process.exit(1);
}
const keys = secretKeysFromEnv(process.env, process.env.AUTH_SECRET);

const db = createDb(url, { max: 1 });
let failed: boolean;
try {
  const verb = dryRun ? "würden umgestellt" : "umgestellt";
  const fields = await rekeySecrets(db, keys, { dryRun });
  console.log(
    `Felder: ${fields.rekeyed} ${verb}, ${fields.current} schon aktuell, ${fields.unreadable} unlesbar`,
  );
  const oauth = await rekeyOAuthClientSecrets(db, keys, { dryRun });
  console.log(
    `oauth_client.client_secret: ${oauth.rekeyed} ${verb}, ${oauth.current} schon aktuell, ` +
      `${oauth.hashed} als Hash (bleiben), ${oauth.unreadable} unlesbar`,
  );
  failed = fields.unreadable + oauth.unreadable > 0;
} finally {
  await db.$client.end();
}
process.exit(failed ? 1 : 0);
