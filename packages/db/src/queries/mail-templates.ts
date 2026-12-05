import { eq } from "drizzle-orm";
import type { Tx } from "../client.js";
import type { AnyMailKey, MailTemplateText } from "../mail-template-rules.js";
import { mailTemplates } from "../schema/index.js";

/* Mailvorlagen (Sprint S9, Schritt 2). Alle Funktionen erwarten withTenant. */

export type MailTemplateRow = typeof mailTemplates.$inferSelect;

export async function getMailTemplate(tx: Tx, key: AnyMailKey): Promise<MailTemplateText | null> {
  const [row] = await tx.select().from(mailTemplates).where(eq(mailTemplates.key, key));
  return row ?? null;
}

export async function listMailTemplates(tx: Tx): Promise<MailTemplateRow[]> {
  return tx.select().from(mailTemplates);
}

/** Speichern; sind alle Felder leer, gilt wieder der Standard (Zeile wird gelöscht) */
export async function saveMailTemplate(
  tx: Tx,
  tenantId: string,
  key: AnyMailKey,
  text: MailTemplateText,
): Promise<void> {
  if (!Object.values(text).some((v) => v.trim())) {
    await resetMailTemplate(tx, key);
    return;
  }
  await tx
    .insert(mailTemplates)
    .values({ tenantId, key, ...text })
    .onConflictDoUpdate({
      target: [mailTemplates.tenantId, mailTemplates.key],
      set: { ...text, updatedAt: new Date() },
    });
}

export async function resetMailTemplate(tx: Tx, key: AnyMailKey): Promise<void> {
  await tx.delete(mailTemplates).where(eq(mailTemplates.key, key));
}
