"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  checkMailTemplate,
  isReviewMailKey,
  MAIL_TEMPLATE_LIMITS,
  resetMailTemplate,
  saveMailTemplate,
  withTenant,
  type MailTemplateText,
  type ReviewMailKey,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { previewReviewMail, type ReviewMailPreview } from "@/lib/jobs/review-mail";
import { requirePermission } from "@/lib/session";

/* Mailvorlagen der Bewertungsmails (Phase R2) – Recht wie die Bewertungen */

export interface MailTemplateState {
  error?: string;
  message?: string;
}

const schema = z.object({
  key: z.string().refine(isReviewMailKey, "Unbekannte Mail."),
  subject: z.string().max(MAIL_TEMPLATE_LIMITS.subject),
  heading: z.string().max(MAIL_TEMPLATE_LIMITS.heading),
  intro: z.string().max(MAIL_TEMPLATE_LIMITS.text),
  outro: z.string().max(MAIL_TEMPLATE_LIMITS.text),
});

type Parsed =
  { ok: false; error: string } | { ok: true; key: ReviewMailKey; text: MailTemplateText };

function parse(form: FormData): Parsed {
  const clean = (name: string) =>
    String(form.get(name) ?? "")
      .replace(/\r\n/g, "\n")
      .trim();
  const parsed = schema.safeParse({
    key: form.get("key"),
    subject: clean("subject"),
    heading: clean("heading"),
    intro: clean("intro"),
    outro: clean("outro"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const { key, ...text } = parsed.data;
  const error = checkMailTemplate(text);
  if (error) return { ok: false, error };
  return { ok: true, key: key as ReviewMailKey, text };
}

const PATH = "/bewertungen/mails";

export async function saveReviewMailAction(
  _prev: MailTemplateState,
  form: FormData,
): Promise<MailTemplateState> {
  const { tenant } = await requirePermission("reviews:write");
  const input = parse(form);
  if (!input.ok) return { error: input.error };
  await withTenant(db, tenant.tenantId, (tx) =>
    saveMailTemplate(tx, tenant.tenantId, input.key, input.text),
  );
  revalidatePath(PATH);
  revalidatePath(`${PATH}/${input.key}`);
  return { message: "Gespeichert – die nächsten Mails gehen mit deinen Texten raus." };
}

export async function resetReviewMailAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("reviews:write");
  const key = String(form.get("key") ?? "");
  if (!isReviewMailKey(key)) return;
  await withTenant(db, tenant.tenantId, (tx) => resetMailTemplate(tx, key));
  revalidatePath(PATH);
  revalidatePath(`${PATH}/${key}`);
}

export async function previewReviewMailAction(form: FormData): Promise<ReviewMailPreview> {
  const { tenant } = await requirePermission("reviews:write");
  const input = parse(form);
  if (!input.ok) return { error: input.error };
  return previewReviewMail(tenant.tenantId, input.key, input.text);
}

export async function sendReviewTestMailAction(form: FormData): Promise<MailTemplateState> {
  const { tenant, session } = await requirePermission("reviews:write");
  const input = parse(form);
  if (!input.ok) return { error: input.error };
  const to = session.user.email;
  if (!to) return { error: "Für die Testmail fehlt deine E-Mail-Adresse." };
  const result = await previewReviewMail(tenant.tenantId, input.key, input.text, { to });
  if ("error" in result) return { error: result.error };
  return { message: `Testmail an ${to} geschickt.` };
}
