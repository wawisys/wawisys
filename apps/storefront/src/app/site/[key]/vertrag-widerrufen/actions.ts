"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { clientIp, createWithdrawal, takeToken, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";

export interface WithdrawState {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
  /** Nach dem Absenden: was eingegangen ist und wann (§ 356a Abs. 4 BGB) */
  received?: { name: string; contract: string; email: string; details: string; at: string };
}

const HOUR = 60 * 60_000;

const schema = z.object({
  name: z.string().trim().min(2, "Bitte gib deinen Namen an.").max(120),
  contract: z
    .string()
    .trim()
    .min(1, "Bitte gib die Bestellnummer oder eine andere Angabe zum Vertrag an.")
    .max(200),
  email: z.email("Bitte gib eine gültige E-Mail-Adresse an.").max(200),
  details: z.string().trim().max(2000),
});

export async function withdrawAction(_prev: WithdrawState, form: FormData): Promise<WithdrawState> {
  const values = {
    name: String(form.get("name") ?? ""),
    contract: String(form.get("contract") ?? ""),
    email: String(form.get("email") ?? "").trim(),
    details: String(form.get("details") ?? ""),
  };
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Bitte prüfe die markierten Felder.", fieldErrors, values };
  }
  const h = await headers();
  const key = h.get("x-shop-key");
  const front = key ? await getFront(key) : null;
  if (!front) return { error: "Shop nicht gefunden.", values };
  // Jeder Widerruf löst Mails aus (an die angegebene Adresse und den Händler): Bremse gegen
  // Skripte – 10 je Stunde und IP, 5 je Stunde und E-Mail-Adresse.
  const ip = clientIp(h.get("x-real-ip"));
  const now = Date.now();
  const email = parsed.data.email.toLowerCase();
  if (
    (ip && takeToken(`withdraw:${front.shop.shopId}:ip:${ip}`, 10, now, HOUR) !== true) ||
    takeToken(`withdraw:${front.shop.shopId}:mail:${email}`, 5, now, HOUR) !== true
  ) {
    return { error: "Zu viele Versuche. Bitte versuche es später noch einmal.", values };
  }
  const withdrawal = await withTenant(db, front.shop.tenantId, (tx) =>
    createWithdrawal(tx, front.shop.tenantId, parsed.data),
  );
  return {
    received: {
      name: withdrawal.name,
      contract: withdrawal.contract,
      email: withdrawal.email,
      details: withdrawal.details,
      at: withdrawal.receivedAt.toLocaleString("de-DE", {
        dateStyle: "long",
        timeStyle: "medium",
        timeZone: "Europe/Berlin",
      }),
    },
  };
}
