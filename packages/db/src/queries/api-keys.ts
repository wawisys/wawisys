import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { apiKeys } from "../schema/index.js";

/** „Zuletzt benutzt“ setzen – höchstens einmal pro Minute, damit nicht jede Anfrage schreibt. */
export async function touchApiKey(tx: Tx, id: string): Promise<void> {
  await tx
    .update(apiKeys)
    .set({ lastUsedAt: sql`now()` })
    .where(
      and(
        eq(apiKeys.id, id),
        or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, sql`now() - interval '1 minute'`)),
      ),
    );
}
