import { sql } from "drizzle-orm";
import type { Executor } from "./client.js";
import {
  classifyClientSecret,
  isCurrent,
  OAUTH_CLIENT_SECRET_CONTEXT,
  open,
  openClientSecret,
  seal,
  sealContext,
  SEALED_FIELDS,
  type SealedField,
  type SecretKeys,
} from "./secret-box.js";

/*
 * Verschlüsselte Werte auf den aktiven Schlüssel von ENCRYPTION_KEYS bringen (secret-box.ts):
 * Altformate (mit AUTH_SECRET/PAYMENT_SECRET verschlüsselt) und Werte unter einem älteren Schlüssel
 * aus ENCRYPTION_KEYS. Beliebig oft: aktuelle Werte bleiben unverändert. Geschrieben wird per
 * Compare-and-Swap (`where spalte = alter Wert`) – ein inzwischen geänderter Wert bleibt, wie er
 * ist. Als Besitzer-Rolle, über alle Firmen. Unlesbares bleibt stehen und wird gezählt.
 * Aufruf: upgrade-secrets.ts (mit --dry-run) und beim Admin-Start, solange *_PREVIOUS gesetzt ist.
 */

export interface RekeyResult {
  rekeyed: number;
  current: number;
  unreadable: number;
  /** Nur oauth_client: als Hash gespeichert – bleibt so, Better Auth prüft ihn selbst */
  hashed: number;
}

/**
 * Ergebnis: null = schon aktuell, Zeichenkette = neu verschlüsselt, false = unlesbar.
 */
export function rekeyValue(
  sealed: string,
  keys: SecretKeys,
  context: string,
): string | null | false {
  try {
    const plain = open(sealed, keys, context);
    return isCurrent(sealed, keys) ? null : seal(plain, keys, context);
  } catch {
    return false;
  }
}

async function swap(
  db: Executor,
  table: string,
  column: string,
  from: string,
  to: string,
): Promise<boolean> {
  const t = sql.identifier(table);
  const c = sql.identifier(column);
  const rows = await db.execute(sql`update ${t} set ${c} = ${to} where ${c} = ${from} returning 1`);
  return rows.length > 0;
}

export async function rekeySecrets(
  db: Executor,
  keys: SecretKeys,
  options: { dryRun?: boolean } = {},
): Promise<RekeyResult> {
  const result: RekeyResult = { rekeyed: 0, current: 0, unreadable: 0, hashed: 0 };
  for (const field of Object.keys(SEALED_FIELDS) as SealedField[]) {
    const [table, column] = field.split(".") as [string, string];
    const c = sql.identifier(column);
    const rows = await db.execute<{ tenantId: string; value: string }>(
      sql`select tenant_id as "tenantId", ${c} as value from ${sql.identifier(table)} where ${c} is not null`,
    );
    for (const { tenantId, value } of rows) {
      const next = rekeyValue(value, keys, sealContext(field, tenantId));
      if (next === null) result.current++;
      else if (next === false) result.unreadable++;
      else if (options.dryRun || (await swap(db, table, column, value, next))) result.rekeyed++;
    }
  }
  return result;
}

/**
 * oauth_client.client_secret: Better Auth hat es bisher selbst mit AUTH_SECRET verschlüsselt
 * (XChaCha20-Poly1305). Verschlüsselt oder im Klartext → versiegeln; ein Hash bleibt (gezählt).
 */
export async function rekeyOAuthClientSecrets(
  db: Executor,
  keys: SecretKeys,
  options: { dryRun?: boolean } = {},
): Promise<RekeyResult> {
  const result: RekeyResult = { rekeyed: 0, current: 0, unreadable: 0, hashed: 0 };
  const rows = await db.execute<{ value: string }>(
    sql`select client_secret as value from oauth_client where client_secret is not null`,
  );
  for (const { value } of rows) {
    const kind = classifyClientSecret(value);
    if (kind === "hashed") {
      result.hashed++;
      continue;
    }
    let next: string | null | false;
    if (kind === "plain") next = seal(value, keys, OAUTH_CLIENT_SECRET_CONTEXT);
    else if (kind === "sealed") next = rekeyValue(value, keys, OAUTH_CLIENT_SECRET_CONTEXT);
    else {
      try {
        next = seal(openClientSecret(value, keys), keys, OAUTH_CLIENT_SECRET_CONTEXT);
      } catch {
        next = false;
      }
    }
    if (next === null) result.current++;
    else if (next === false) result.unreadable++;
    else if (options.dryRun || (await swap(db, "oauth_client", "client_secret", value, next)))
      result.rekeyed++;
  }
  return result;
}
