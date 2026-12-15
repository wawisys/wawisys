"use server";

import { headers } from "next/headers";
import { z } from "zod";
import {
  clientIp,
  createSubscriptionCancellation,
  formatDeliveryDate,
  takeToken,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";

export interface CancelState {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
  /** Nach „Jetzt kündigen“: was eingegangen ist, wann, und wann das Abo endet (§ 312k Abs. 4) */
  received?: {
    name: string;
    contract: string;
    email: string;
    kind: string;
    effective: string;
    at: string;
    result: string;
  };
}

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** Versuche je E-Mail-Adresse und Tag, die sofort wirken dürfen; danach prüft der Händler */
const DIRECT_PER_EMAIL = 3;

const schema = z
  .object({
    name: z.string().trim().min(2, "Bitte gib deinen Namen an.").max(120),
    contract: z
      .string()
      .trim()
      .min(1, "Bitte gib die Abo-Nummer oder eine andere Angabe zum Vertrag an.")
      .max(200),
    email: z.email("Bitte gib die E-Mail-Adresse deines Abos an.").max(200),
    kind: z.enum(["ordinary", "extraordinary"], "Bitte wähle die Art der Kündigung."),
    reason: z.string().trim().max(2000),
    when: z.enum(["next", "date"], "Bitte wähle den Zeitpunkt."),
    date: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "extraordinary" && v.reason === "")
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Bitte gib bei einer außerordentlichen Kündigung den Grund an.",
      });
    if (v.when === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(v.date))
      ctx.addIssue({ code: "custom", path: ["date"], message: "Bitte wähle ein Datum." });
  });

const at = (date: Date) =>
  date.toLocaleString("de-DE", {
    dateStyle: "long",
    timeStyle: "medium",
    timeZone: "Europe/Berlin",
  });

/** Kündigung abschicken. Der Shop kommt aus dem Proxy-Header, nie aus dem Formular. */
export async function cancelAction(_prev: CancelState, form: FormData): Promise<CancelState> {
  const values = Object.fromEntries(
    ["name", "contract", "email", "kind", "reason", "when", "date"].map((k) => [
      k,
      String(form.get(k) ?? ""),
    ]),
  );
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
  // Bremse gegen Skripte, die Abo-Nummern durchprobieren: 10 Kündigungen je Stunde und IP
  const ip = clientIp(h.get("x-real-ip"));
  if (ip && takeToken(`cancel:${front.shop.shopId}:ip:${ip}`, 10, Date.now(), HOUR) !== true) {
    return { error: "Zu viele Versuche. Bitte versuche es später noch einmal.", values };
  }
  const data = parsed.data;
  // Abo-Nummern sind fortlaufend: Wer die E-Mail-Adresse kennt, könnte Nummern durchprobieren.
  // Ab dem vierten Versuch je Adresse und Tag geht die Kündigung trotzdem ein (§ 312k BGB), wirkt
  // aber nicht mehr sofort – der Händler prüft sie.
  const reviewOnly =
    takeToken(
      `cancel:${front.shop.shopId}:mail:${data.email.trim().toLowerCase()}`,
      DIRECT_PER_EMAIL,
      Date.now(),
      DAY,
    ) !== true;
  const { cancellation, endsAfterDelivery } = await withTenant(db, front.shop.tenantId, (tx) =>
    createSubscriptionCancellation(tx, front.shop.tenantId, {
      name: data.name,
      email: data.email,
      contract: data.contract,
      kind: data.kind,
      reason: data.reason,
      effectiveDate: data.when === "date" ? data.date : null,
      reviewOnly,
    }),
  );
  // Ob die Angaben zu einem Abo passen, verraten wir hier nicht – nur, ob sie sofort wirkt
  const result =
    endsAfterDelivery !== null
      ? "Deine Kündigung ist wirksam – wann dein Abo endet, steht in der Mail."
      : "Der Händler prüft deine Kündigung und teilt dir mit, zu wann dein Vertrag endet.";
  return {
    received: {
      name: cancellation.name,
      contract: cancellation.contract,
      email: cancellation.email,
      kind: cancellation.kind === "ordinary" ? "ordentlich" : "außerordentlich",
      effective: cancellation.effectiveDate
        ? formatDeliveryDate(new Date(`${cancellation.effectiveDate}T12:00:00Z`))
        : "nächstmöglicher Zeitpunkt",
      at: at(cancellation.receivedAt),
      result,
    },
  };
}
