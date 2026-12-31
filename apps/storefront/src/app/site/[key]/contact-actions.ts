"use server";

import { headers } from "next/headers";
import { z } from "zod";
import {
  clientIp,
  CONTACT_MESSAGE_MAX,
  CONTACT_MESSAGE_MIN,
  CONTACT_TOPIC_MAX,
  enqueueContactMail,
  takeToken,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";

/* Kontaktformular (Sprint W9): Anfrage prüfen und als Mail an den Händler einreihen. */

const HOUR = 60 * 60_000;

export type ContactState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Eingaben zurück ins Formular, wenn etwas nicht passt */
  values?: { name: string; email: string; topic: string; message: string };
};

const contactSchema = z.object({
  name: z.string().trim().min(2, "Bitte gib deinen Namen an.").max(80, "Höchstens 80 Zeichen."),
  email: z.email("Bitte gib eine gültige E-Mail-Adresse an.").max(200, "Die Adresse ist zu lang."),
  topic: z.string().trim().max(CONTACT_TOPIC_MAX).default(""),
  message: z
    .string()
    .trim()
    .min(CONTACT_MESSAGE_MIN, `Bitte schreib mindestens ${CONTACT_MESSAGE_MIN} Zeichen.`)
    .max(CONTACT_MESSAGE_MAX, `Höchstens ${CONTACT_MESSAGE_MAX} Zeichen.`),
  page: z.string().max(300).default("/"),
});

export async function sendContactAction(
  _prev: ContactState,
  form: FormData,
): Promise<ContactState> {
  // Ausgefülltes Fangfeld: so tun, als wäre alles gut
  if (String(form.get("website") ?? "") !== "") return { ok: true };
  const field = (name: string, max: number) => String(form.get(name) ?? "").slice(0, max);
  const values = {
    name: field("name", 80),
    email: field("email", 200),
    topic: field("topic", CONTACT_TOPIC_MAX),
    message: field("message", CONTACT_MESSAGE_MAX),
  };
  const parsed = contactSchema.safeParse({
    name: form.get("name") ?? "",
    email: String(form.get("email") ?? "").trim(),
    topic: form.get("topic") ?? "",
    message: form.get("message") ?? "",
    page: field("page", 300) || "/",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Bitte prüfe die markierten Felder.", fieldErrors, values };
  }
  const h = await headers();
  const key = h.get("x-shop-key");
  const front = key ? await getFront(key) : null;
  if (!front) throw new Error("Shop nicht gefunden");
  const { tenantId, shopId } = front.shop;
  const data = parsed.data;
  const ip = clientIp(h.get("x-real-ip"));
  const byIp = ip ? takeToken(`contact:${shopId}:ip:${ip}`, 10, Date.now(), HOUR) : true;
  const byMail = takeToken(
    `contact:${shopId}:mail:${data.email.toLowerCase()}`,
    5,
    Date.now(),
    HOUR,
  );
  if (byIp !== true || byMail !== true)
    return {
      error: "Zu viele Anfragen in kurzer Zeit. Bitte versuche es später noch einmal.",
      values,
    };
  await withTenant(db, tenantId, (tx) => enqueueContactMail(tx, tenantId, data));
  return { ok: true };
}
