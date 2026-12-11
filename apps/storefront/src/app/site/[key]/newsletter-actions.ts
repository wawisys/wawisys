"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  clientIp,
  confirmNewsletter,
  defaultNewsletterConsent,
  NEWSLETTER_PRIVACY_NOTE,
  subscribeNewsletter,
  takeToken,
  unsubscribeNewsletter,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";

/* Newsletter (W4, docs/NEWSLETTER.md): anmelden, bestätigen und abmelden – jeweils per Formular. */

const HOUR = 60 * 60_000;
const TOKEN = /^[\w-]{20,64}$/;

async function context() {
  const h = await headers();
  const key = h.get("x-shop-key");
  const front = key ? await getFront(key) : null;
  if (!key || !front) throw new Error("Shop nicht gefunden");
  return { key, front, base: h.get("x-shop-base") ?? "", ip: clientIp(h.get("x-real-ip")) };
}

export type NewsletterState = { ok?: boolean; error?: string };

const signupSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Bitte gib deine E-Mail-Adresse ein.")
    .max(200, "Die E-Mail-Adresse ist zu lang.")
    .email("Bitte gib eine gültige E-Mail-Adresse ein."),
  source: z.string().max(300).default("/"),
  /** Verstecktes Feld: Menschen lassen es leer */
  website: z.string().max(0).optional(),
});

/**
 * Anmelden. Die Antwort ist immer gleich, egal ob die Adresse neu, unbestätigt oder schon
 * angemeldet ist – so lässt sich nicht herausfinden, wer den Newsletter bekommt.
 */
export async function subscribeNewsletterAction(
  _prev: NewsletterState,
  form: FormData,
): Promise<NewsletterState> {
  const parsed = signupSchema.safeParse({
    email: form.get("email") ?? "",
    source: form.get("source") ?? "/",
    website: form.get("website") ?? "",
  });
  if (!parsed.success) {
    // Bot im versteckten Feld: still „erfolgreich“, damit er nicht nachbessert
    if (parsed.error.issues.some((i) => i.path[0] === "website")) return { ok: true };
    return { error: parsed.error.issues[0]?.message ?? "Bitte prüfe deine Eingabe." };
  }
  const { key, front, ip } = await context();
  const email = parsed.data.email.toLowerCase();
  if (
    (ip && takeToken(`${key}:newsletter-ip:${ip}`, 10, Date.now(), HOUR) !== true) ||
    takeToken(`${key}:newsletter-mail:${email}`, 3, Date.now(), HOUR) !== true
  )
    return { error: "Zu viele Anmeldungen in kurzer Zeit. Bitte versuche es später noch einmal." };
  await withTenant(db, front.shop.tenantId, (tx) =>
    subscribeNewsletter(tx, front.shop.tenantId, {
      email,
      consentText: `${defaultNewsletterConsent(front.shop.name)} ${NEWSLETTER_PRIVACY_NOTE}`,
      source: parsed.data.source.startsWith("/") ? parsed.data.source : "/",
      ip,
    }),
  );
  return { ok: true };
}

/** Bestätigen per Knopf (nicht schon beim Öffnen – Mailprogramme rufen Links vorab auf) */
export async function confirmNewsletterAction(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const { front, base, ip } = await context();
  if (!TOKEN.test(token)) redirect(`${base}/`);
  const email = await withTenant(db, front.shop.tenantId, (tx) => confirmNewsletter(tx, token, ip));
  redirect(`${base}/newsletter/bestaetigen/${token}?${email ? "erledigt=1" : "ungueltig=1"}`);
}

/** Abmelden per Knopf; unbekannte Links verraten nichts */
export async function unsubscribeNewsletterAction(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const { front, base } = await context();
  if (TOKEN.test(token)) {
    await withTenant(db, front.shop.tenantId, (tx) => unsubscribeNewsletter(tx, token));
  }
  redirect(`${base}/newsletter/abmelden/${encodeURIComponent(token)}?erledigt=1`);
}
