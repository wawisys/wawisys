import { argon2, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Executor } from "./client.js";
import { account } from "./schema/index.js";

/*
 * Passwörter (SECURITY.md): Argon2id mit m = 64 MiB, t = 3, p = 1 aus node:crypto (ab Node 24.7),
 * gespeichert als PHC-String $argon2id$v=19$m=…,t=…,p=…$<salt>$<hash>. Better Auth ruft
 * hashPassword/verifyPassword über emailAndPassword.password (apps/admin/src/lib/auth.ts).
 *
 * Altbestand: Better Auths scrypt (N = 2^14, r = 16, p = 1, 64 Byte, Format <salt-hex>:<key-hex>).
 * Wird weiter geprüft und nach der nächsten erfolgreichen Anmeldung durch Argon2id ersetzt
 * (upgradePasswordHash).
 */

const ARGON2 = { memory: 65_536, passes: 3, parallelism: 1, tagLength: 32 } as const;
const SALT_BYTES = 16;
const PREFIX = `$argon2id$v=19$m=${ARGON2.memory},t=${ARGON2.passes},p=${ARGON2.parallelism}$`;

function argon2id(
  password: string,
  salt: Buffer,
  params: { memory: number; passes: number; parallelism: number; tagLength: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    argon2(
      "argon2id",
      { message: password.normalize("NFKC"), nonce: salt, ...params },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await argon2id(password, salt, ARGON2);
  return `${PREFIX}${salt.toString("base64").replace(/=+$/, "")}$${key.toString("base64").replace(/=+$/, "")}`;
}

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export async function verifyPassword({
  hash,
  password,
}: {
  hash: string;
  password: string;
}): Promise<boolean> {
  const phc = PHC.exec(hash);
  if (phc) {
    const [, m, t, p, salt, expected] = phc;
    const want = Buffer.from(expected!, "base64");
    // Grenzen gegen manipulierte Hashes in der Datenbank (Speicher, Laufzeit)
    const params = { memory: Number(m), passes: Number(t), parallelism: Number(p) };
    if (params.memory > 1_048_576 || params.passes > 10 || params.parallelism > 16) return false;
    if (want.length < 16 || want.length > 64) return false;
    const key = await argon2id(password, Buffer.from(salt!, "base64"), {
      ...params,
      tagLength: want.length,
    });
    return timingSafeEqual(key, want);
  }
  return verifyLegacyScrypt(hash, password);
}

/** Ist der Hash nicht Argon2id mit den aktuellen Parametern? */
export function needsRehash(hash: string): boolean {
  return !hash.startsWith(PREFIX);
}

/** Better Auths bisheriges Verfahren (@better-auth/utils/password), nur noch zum Prüfen */
function verifyLegacyScrypt(hash: string, password: string): Promise<boolean> {
  const [salt, key] = hash.split(":");
  if (!salt || !key || !/^[0-9a-f]+$/i.test(key)) return Promise.resolve(false);
  const want = Buffer.from(key, "hex");
  const N = 16_384;
  const r = 16;
  return new Promise((resolve, reject) =>
    // Better Auth nimmt die Hex-Zeichenkette selbst als Salt (nicht die Bytes)
    scrypt(
      password.normalize("NFKC"),
      salt,
      want.length,
      { N, r, p: 1, maxmem: 128 * N * r * 2 },
      (error, derived) => {
        if (error) return reject(error);
        resolve(derived.length === want.length && timingSafeEqual(derived, want));
      },
    ),
  );
}

/**
 * Nach erfolgreicher Anmeldung: alten Hash durch Argon2id ersetzen. Prüft das Passwort selbst
 * noch einmal, schreibt also nie einen Hash für ein falsches Passwort. true = umgestellt.
 */
export async function upgradePasswordHash(
  db: Executor,
  userId: string,
  password: string,
): Promise<boolean> {
  const where = and(eq(account.userId, userId), eq(account.providerId, "credential"));
  const [row] = await db
    .select({ id: account.id, password: account.password })
    .from(account)
    .where(where);
  if (!row?.password || !needsRehash(row.password)) return false;
  if (!(await verifyPassword({ hash: row.password, password }))) return false;
  await db
    .update(account)
    .set({ password: await hashPassword(password), updatedAt: new Date() })
    .where(and(where, eq(account.id, row.id), eq(account.password, row.password)));
  return true;
}
