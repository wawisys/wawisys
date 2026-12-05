"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  checkMailTemplate,
  isMailTemplateKey,
  MAIL_TEMPLATE_LIMITS,
  resetMailTemplate,
  saveMailTemplate,
  withTenant,
  type MailTemplateText,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { previewSubscriptionMail, type MailPreview } from "@/lib/jobs/subscription-mail";
import { requirePermission } from "@/lib/session";

/* Mailvorlagen der Abo-Mails (Sprint S9, Schritt 2) – Recht wie die Abo-Einstellungen */

export interface MailTemplateState {
  error?: string;
  message?: string;
}

const schema = z.object({
  key: z.string().refine(isMailTemplateKey, "Unbekannte Mail."),
  subject: z.string().max(MAIL_TEMPLATE_LIMITS.subject),
  heading: z.string().max(MAIL_TEMPLATE_LIMITS.heading),
  intro: z.string().max(MAIL_TEMPLATE_LIMITS.text),
  outro: z.string().max(MAIL_TEMPLATE_LIMITS.text),
});

type Parsed =
  | { ok: false; error: string }
  | { ok: true; key: Parameters<typeof previewSubscriptionMail>[1]; text: MailTemplateText };

function parse(form: FormData): Parsed {
  const parsed = schema.safeParse({
    key: form.get("key"),
    subject: String(form.get("subject") ?? "").trim(),
    heading: String(form.get("heading") ?? "").trim(),
    intro: String(form.get("intro") ?? "")
      .replace(/\r\n/g, "\n")
      .trim(),
    outro: String(form.get("outro") ?? "")
      .replace(/\r\n/g, "\n")
      .trim(),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const { key, ...text } = parsed.data;
  const error = checkMailTemplate(text);
  if (error) return { ok: false, error };
  return { ok: true, key: key as Parameters<typeof previewSubscriptionMail>[1], text };
}

const PATH = "/einstellungen/abos/mails";

export async function saveMailTemplateAction(
  _prev: MailTemplateState,
  form: FormData,
): Promise<MailTemplateState> {
  const { tenant } = await requirePermission("subscriptions:write");
  const input = parse(form);
  if (!input.ok) return { error: input.error };
  await withTenant(db, tenant.tenantId, (tx) =>
    saveMailTemplate(tx, tenant.tenantId, input.key, input.text),
  );
  revalidatePath(PATH);
  revalidatePath(`${PATH}/${input.key}`);
  return { message: "Gespeichert – die nächsten Mails gehen mit deinen Texten raus." };
}

export async function resetMailTemplateAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("subscriptions:write");
  const key = String(form.get("key") ?? "");
  if (!isMailTemplateKey(key)) return;
  await withTenant(db, tenant.tenantId, (tx) => resetMailTemplate(tx, key));
  revalidatePath(PATH);
  revalidatePath(`${PATH}/${key}`);
}

/** Vorschau mit den eingegebenen (noch nicht gespeicherten) Texten */
export async function previewMailAction(form: FormData): Promise<MailPreview> {
  const { tenant } = await requirePermission("subscriptions:write");
  const input = parse(form);
  if (!input.ok) return { error: input.error };
  return previewSubscriptionMail(tenant.tenantId, input.key, input.text);
}

/** Testmail an die eigene Adresse – mit den eingegebenen Texten, Betreff mit „[Test]“ */
export async function sendTestMailAction(form: FormData): Promise<MailTemplateState> {
  const { tenant, session } = await requirePermission("subscriptions:write");
  const input = parse(form);
  if (!input.ok) return { error: input.error };
  const to = session.user.email;
  if (!to) return { error: "Für die Testmail fehlt deine E-Mail-Adresse." };
  const result = await previewSubscriptionMail(tenant.tenantId, input.key, input.text, { to });
  if ("error" in result) return { error: result.error };
  return { message: `Testmail an ${to} geschickt.` };
}
