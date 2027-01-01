"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  cancelRestockAlert,
  clientIp,
  confirmRestockAlert,
  requestRestockAlert,
  restockConsent,
  takeToken,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";
import { memberSession } from "@/lib/portal";

/* Mail „Wieder da“ (Sprint C15): eintragen, bestätigen und austragen – jeweils per Formular. */

const HOUR = 60 * 60_000;
const TOKEN = /^[\w-]{20,64}$/;

async function context() {
  const h = await headers();
  const key = h.get("x-shop-key");
  const front = key ? await getFront(key) : null;
  if (!key || !front) throw new Error("Shop nicht gefunden");
  return { key, front, base: h.get("x-shop-base") ?? "", ip: clientIp(h.get("x-real-ip")) };
}

export type RestockState = { ok?: boolean; error?: string };

const schema = z.object({
  variantId: z.uuid("Bitte lade die Seite neu."),
  email: z
    .string()
    .trim()
    .min(1, "Bitte gib deine E-Mail-Adresse ein.")
    .max(200, "Die E-Mail-Adresse ist zu lang.")
    .email("Bitte gib eine gültige E-Mail-Adresse ein."),
  /** Verstecktes Feld: Menschen lassen es leer */
  website: z.string().max(0).optional(),
});

/** Eintragen. Die Antwort verrät nicht, ob die Adresse hier schon wartet. */
export async function requestRestockAction(
  _prev: RestockState,
  form: FormData,
): Promise<RestockState> {
  const parsed = schema.safeParse({
    variantId: form.get("variantId") ?? "",
    email: form.get("email") ?? "",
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
    (ip && takeToken(`${key}:restock-ip:${ip}`, 20, Date.now(), HOUR) !== true) ||
    takeToken(`${key}:restock-mail:${email}`, 10, Date.now(), HOUR) !== true
  )
    return { error: "Zu viele Versuche in kurzer Zeit. Bitte versuche es später noch einmal." };
  const member = Boolean((await memberSession(front))?.membership);
  const result = await withTenant(db, front.shop.tenantId, (tx) =>
    requestRestockAlert(tx, front.shop.tenantId, {
      variantId: parsed.data.variantId,
      email,
      consentText: restockConsent(front.shop.name),
      member,
    }),
  );
  if (result === "available")
    return { error: "Gute Nachricht: Der Artikel ist schon wieder da. Bitte lade die Seite neu." };
  if (result === "gone")
    return { error: "Für diesen Artikel geht das gerade nicht. Bitte lade die Seite neu." };
  return { ok: true };
}

/** Bestätigen per Knopf (nicht schon beim Öffnen – Mailprogramme rufen Links vorab auf) */
export async function confirmRestockAction(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const { front, base } = await context();
  if (!TOKEN.test(token)) redirect(`${base}/`);
  await withTenant(db, front.shop.tenantId, (tx) => confirmRestockAlert(tx, token));
  redirect(`${base}/wieder-da/${token}`);
}

/** Austragen per Knopf; unbekannte Links verraten nichts */
export async function cancelRestockAction(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const { front, base } = await context();
  if (!TOKEN.test(token)) redirect(`${base}/`);
  await withTenant(db, front.shop.tenantId, (tx) => cancelRestockAlert(tx, token));
  redirect(`${base}/wieder-da/${token}?ausgetragen=1`);
}
