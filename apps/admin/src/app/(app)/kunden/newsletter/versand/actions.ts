"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  cancelNewsletterCampaign,
  createNewsletterCampaign,
  deleteNewsletterCampaign,
  getNewsletterCampaign,
  NEWSLETTER_LIMITS,
  NewsletterError,
  saveNewsletterCampaign,
  schema,
  startNewsletterCampaign,
  takeToken,
  withTenant,
} from "@wawisys/db";
import { safeHref } from "@wawisys/db/content";
import { db } from "@/lib/db";
import { sendMail } from "@/lib/mail";
import { renderNewsletterMail } from "@/lib/newsletter-render";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";

/* Newsletter versenden (W4, Schritt 2): Entwurf, Testmail, Start, Stopp. Recht newsletter:send. */

const HOUR = 60 * 60_000;
const id = z.uuid();
const path = (campaignId: string) => `/kunden/newsletter/versand/${campaignId}`;

export async function createCampaignAction(): Promise<void> {
  const context = await requirePermission("newsletter:send");
  const campaignId = await withTenant(db, context.tenant.tenantId, (tx) =>
    createNewsletterCampaign(tx, context.tenant.tenantId, context.session.user.id),
  );
  redirect(path(campaignId));
}

const campaignSchema = z.object({
  subject: z
    .string()
    .trim()
    .max(
      NEWSLETTER_LIMITS.subject,
      `Der Betreff darf höchstens ${NEWSLETTER_LIMITS.subject} Zeichen haben.`,
    ),
  preheader: z
    .string()
    .trim()
    .max(
      NEWSLETTER_LIMITS.preheader,
      `Der Vorschautext darf höchstens ${NEWSLETTER_LIMITS.preheader} Zeichen haben.`,
    ),
  body: z
    .string()
    .max(
      NEWSLETTER_LIMITS.body,
      `Der Text darf höchstens ${NEWSLETTER_LIMITS.body} Zeichen haben.`,
    ),
  ctaLabel: z
    .string()
    .trim()
    .max(
      NEWSLETTER_LIMITS.ctaLabel,
      `Der Knopf darf höchstens ${NEWSLETTER_LIMITS.ctaLabel} Zeichen haben.`,
    ),
  ctaHref: z
    .string()
    .trim()
    .refine((v) => v === "" || safeHref(v) !== null, {
      message: "Ziel des Knopfs: eigener Pfad wie /alle oder eine Adresse mit https://",
    }),
});

export type CampaignState = {
  ok?: string;
  error?: string;
  /** Eingaben zurück ins Formular – React setzt es nach dem Absenden zurück */
  values?: { subject: string; preheader: string; body: string; ctaLabel: string; ctaHref: string };
};

/** Speichern; mit intent=test danach eine Testmail an die eigene Adresse */
export async function saveCampaignAction(
  _prev: CampaignState,
  form: FormData,
): Promise<CampaignState> {
  const context = await requirePermission("newsletter:send");
  const campaignId = id.safeParse(form.get("id"));
  if (!campaignId.success) return { error: "Newsletter nicht gefunden." };
  const values = {
    subject: String(form.get("subject") ?? ""),
    preheader: String(form.get("preheader") ?? ""),
    body: String(form.get("body") ?? ""),
    ctaLabel: String(form.get("ctaLabel") ?? ""),
    ctaHref: String(form.get("ctaHref") ?? ""),
  };
  const parsed = campaignSchema.safeParse(values);
  if (!parsed.success)
    return { values, error: parsed.error.issues[0]?.message ?? "Bitte prüfe die Eingaben." };
  const tenantId = context.tenant.tenantId;
  try {
    await withTenant(db, tenantId, (tx) =>
      saveNewsletterCampaign(tx, campaignId.data, parsed.data),
    );
  } catch (error) {
    if (error instanceof NewsletterError) return { values, error: error.message };
    throw error;
  }
  revalidatePath(path(campaignId.data));
  if (form.get("intent") !== "test") return { values, ok: "Gespeichert." };

  if (!parsed.data.subject || !parsed.data.body.trim())
    return { values, error: "Für die Testmail braucht es Betreff und Text." };
  const user = context.session.user;
  if (takeToken(`newsletter-test:${user.id}`, 10, Date.now(), HOUR) !== true)
    return { values, error: "Zu viele Testmails in kurzer Zeit. Bitte warte etwas." };
  const { shop, company } = await withTenant(db, tenantId, async (tx) => ({
    shop: (await tx.select().from(schema.shops).limit(1))[0]!,
    company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
  }));
  const mail = renderNewsletterMail({
    shop: { name: shop.name, url: shopUrl(shop.slug) },
    company,
    campaign: parsed.data,
    unsubscribeUrl: null,
  });
  try {
    await sendMail({
      to: user.email,
      fromName: shop.name,
      replyTo: company?.email ?? undefined,
      channel: "newsletter",
      ...mail,
      subject: `[Test] ${mail.subject}`,
    });
  } catch {
    return {
      values,
      error: "Die Testmail ließ sich nicht verschicken. Bitte versuch es später noch einmal.",
    };
  }
  return { values, ok: `Gespeichert – Testmail an ${user.email} ist unterwegs.` };
}

export type StartState = { error?: string };

export async function startCampaignAction(_prev: StartState, form: FormData): Promise<StartState> {
  const context = await requirePermission("newsletter:send");
  const campaignId = id.safeParse(form.get("id"));
  if (!campaignId.success) return { error: "Newsletter nicht gefunden." };
  if (form.get("bestaetigt") !== "on")
    return {
      error: "Bitte bestätige, dass du den Newsletter jetzt an alle Angemeldeten senden willst.",
    };
  try {
    await withTenant(db, context.tenant.tenantId, (tx) =>
      startNewsletterCampaign(
        tx,
        context.tenant.tenantId,
        campaignId.data,
        context.session.user.id,
      ),
    );
  } catch (error) {
    if (error instanceof NewsletterError) return { error: error.message };
    throw error;
  }
  revalidatePath("/kunden/newsletter/versand");
  redirect(path(campaignId.data));
}

export async function cancelCampaignAction(form: FormData): Promise<void> {
  const context = await requirePermission("newsletter:send");
  const campaignId = id.safeParse(form.get("id"));
  if (!campaignId.success) return;
  await withTenant(db, context.tenant.tenantId, async (tx) => {
    const c = await getNewsletterCampaign(tx, campaignId.data);
    if (c?.status === "sending") await cancelNewsletterCampaign(tx, campaignId.data);
  });
  revalidatePath(path(campaignId.data));
}

export async function deleteCampaignAction(form: FormData): Promise<void> {
  const context = await requirePermission("newsletter:send");
  const campaignId = id.safeParse(form.get("id"));
  if (campaignId.success) {
    try {
      await withTenant(db, context.tenant.tenantId, (tx) =>
        deleteNewsletterCampaign(tx, campaignId.data),
      );
    } catch (error) {
      if (!(error instanceof NewsletterError)) throw error;
    }
  }
  redirect("/kunden/newsletter/versand");
}
