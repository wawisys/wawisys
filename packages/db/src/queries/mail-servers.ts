import { eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { mailServers, type MailServerChecks } from "../schema/index.js";
import type { MailServerInput } from "../mail-server-rules.js";

/*
 * Eigener Mailserver des Händlers (KI Automat Sprint 5). Das Passwort kommt verschlüsselt aus dem
 * Admin (secret-box, Kontext mail_servers.password_encrypted) und geht nie zurück an die Seite.
 */

export type MailServer = typeof mailServers.$inferSelect;

export async function getMailServer(tx: Tx): Promise<MailServer | null> {
  const [row] = await tx.select().from(mailServers);
  return row ?? null;
}

/**
 * Speichern. passwordEncrypted null = altes Passwort behalten. Ändert sich etwas, gilt der Server
 * als ungeprüft – bis zur nächsten bestandenen Prüfung keine Angebotsmail.
 */
export async function saveMailServer(
  tx: Tx,
  tenantId: string,
  input: MailServerInput & { passwordEncrypted: string | null },
  userId: string | null,
): Promise<void> {
  const before = await getMailServer(tx);
  if (!before && !input.passwordEncrypted) throw new Error("Passwort fehlt.");
  const values = {
    host: input.host.trim().toLowerCase(),
    port: input.port,
    username: input.username.trim(),
    fromName: input.fromName.trim(),
    fromAddress: input.fromAddress.trim().toLowerCase(),
    dkimSelector: input.dkimSelector.trim().toLowerCase(),
    perHour: input.perHour,
  };
  const changed =
    !before ||
    !!input.passwordEncrypted ||
    (Object.keys(values) as (keyof typeof values)[]).some((k) => before[k] !== values[k]);
  const reset = changed ? { checks: {}, checkedAt: null, verifiedAt: null } : {};
  await tx
    .insert(mailServers)
    .values({
      tenantId,
      ...values,
      passwordEncrypted: input.passwordEncrypted ?? before!.passwordEncrypted,
      updatedBy: userId,
    })
    .onConflictDoUpdate({
      target: mailServers.tenantId,
      set: {
        ...values,
        ...(input.passwordEncrypted ? { passwordEncrypted: input.passwordEncrypted } : {}),
        ...reset,
        updatedBy: userId,
        updatedAt: sql`now()`,
      },
    });
}

/** Ergebnis der Prüfung; geprüft nur, wenn alle fünf Punkte bestanden sind */
export async function saveMailServerChecks(tx: Tx, checks: MailServerChecks): Promise<boolean> {
  const verified = (["smtp", "testMail", "spf", "dkim", "dmarc"] as const).every(
    (k) => checks[k]?.ok,
  );
  await tx.update(mailServers).set({
    checks,
    checkedAt: sql`now()`,
    verifiedAt: verified ? sql`now()` : null,
    updatedAt: sql`now()`,
  });
  return verified;
}

export async function deleteMailServer(tx: Tx): Promise<void> {
  await tx.delete(mailServers).where(eq(mailServers.tenantId, sql`app_tenant_id()`));
}

/** Werbemails der letzten Stunde (Newsletter und Angebotsmails) – für das Stundenlimit */
export async function marketingSentLastHour(tx: Tx): Promise<number> {
  const rows = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n from newsletter_deliveries
    where status = 'sent' and sent_at > now() - interval '1 hour'`);
  return Number(rows[0]?.n ?? 0);
}
