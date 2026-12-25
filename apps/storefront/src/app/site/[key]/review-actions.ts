"use server";

import { randomBytes } from "node:crypto";
import path from "node:path";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  and,
  clientIp,
  confirmQuestion,
  confirmReview,
  eq,
  getReviewSettings,
  QUESTION_MAX,
  QUESTION_MIN,
  schema,
  submitQuestion,
  optOutReviewRequests,
  reportReview,
  REVIEW_REPORT_DETAILS_MAX,
  REVIEW_REPORT_REASONS,
  ReviewError,
  takeToken,
  voteReview,
  withTenant,
} from "@wawisys/db";
import { removeImage } from "@wawisys/media";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getFront } from "@/lib/front";

/*
 * Bewertungen im Shop (Phase R1–R4): „Hilfreich?“, Bestätigung per Link, Abmelden, Melden,
 * Kundenfragen zum Artikel.
 */

const VOTER_COOKIE = "wws_voter";
const HOUR = 60 * 60_000;

async function front() {
  const key = (await headers()).get("x-shop-key");
  const found = key ? await getFront(key) : null;
  if (!found) throw new Error("Shop nicht gefunden");
  return found;
}

/**
 * Stimme abgeben. Die zufällige Kennung im Cookie ist nötig, damit jede Person einmal zählt
 * (vom Besucher angeforderte Funktion, daher ohne Einwilligung zulässig); gespeichert wird nur ihr Hash.
 */
export async function voteReviewAction(reviewId: string, value: 1 | -1): Promise<boolean> {
  if (!z.uuid().safeParse(reviewId).success || (value !== 1 && value !== -1)) return false;
  const shop = await front();
  const h = await headers();
  const ip = clientIp(h.get("x-real-ip"));
  if (ip && takeToken(`review-vote:${shop.shop.shopId}:${ip}`, 60, Date.now(), HOUR) !== true)
    return false;
  const jar = await cookies();
  let voter = jar.get(VOTER_COOKIE)?.value;
  if (!voter || !/^[\w-]{20,64}$/.test(voter)) {
    voter = randomBytes(18).toString("base64url");
    jar.set(VOTER_COOKIE, voter, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  await withTenant(db, shop.shop.tenantId, (tx) =>
    voteReview(tx, shop.shop.tenantId, reviewId, voter, value),
  );
  return true;
}

/** Bestätigen per Knopf (nicht schon beim Öffnen des Links – Mailprogramme rufen Links vorab auf) */
export async function confirmReviewAction(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const shop = await front();
  const base = (await headers()).get("x-shop-base") ?? "";
  if (!/^[\w-]{20,64}$/.test(token)) redirect(`${base}/`);
  const result = await withTenant(db, shop.shop.tenantId, (tx) => confirmReview(tx, token));
  if (result.outcome === "invalid") redirect(`${base}/bewertung/bestaetigen/${token}`);
  const root = path.resolve(env.STORAGE_DIR);
  await Promise.all(result.removed.map((image) => removeImage(root, image).catch(() => {})));
  const notice =
    result.outcome === "published"
      ? "veroeffentlicht"
      : result.outcome === "pending"
        ? "pruefung"
        : "kein-kauf";
  // Shopbewertung (R4): zurück auf die Seite „Alle Bewertungen“, Reiter Shop
  redirect(
    result.productSlug
      ? `${base}/produkt/${result.productSlug}?bewertung=${notice}#bewertungen`
      : `${base}/bewertungen?art=shop&bewertung=${notice}#bewertungen`,
  );
}

/** Abmelden von Bitten um Bewertung (R2); unbekannte Links verraten nichts */
export async function optOutReviewsAction(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const shop = await front();
  const base = (await headers()).get("x-shop-base") ?? "";
  if (/^[\w-]{20,64}$/.test(token)) {
    await withTenant(db, shop.shop.tenantId, (tx) =>
      optOutReviewRequests(tx, shop.shop.tenantId, token),
    );
  }
  redirect(`${base}/bewertungen/abmelden/${encodeURIComponent(token)}?erledigt=1`);
}

export type ReportState = { ok?: boolean; error?: string };

const reportSchema = z.object({
  reviewId: z.uuid(),
  reason: z.enum(REVIEW_REPORT_REASONS, "Bitte einen Grund wählen."),
  details: z
    .string()
    .trim()
    .max(REVIEW_REPORT_DETAILS_MAX, `Höchstens ${REVIEW_REPORT_DETAILS_MAX} Zeichen.`),
  name: z.string().trim().max(80, "Name: höchstens 80 Zeichen."),
  email: z.union([
    z.literal(""),
    z.email("Bitte eine gültige E-Mail-Adresse angeben oder das Feld leer lassen.").max(200),
  ]),
  truth: z.literal("on", "Bitte bestätige, dass deine Angaben stimmen."),
});

/** Bewertung melden (DSA Art. 16) – der Händler entscheidet, mit Rückmeldung per Mail */
export async function reportReviewAction(_prev: ReportState, form: FormData): Promise<ReportState> {
  const parsed = reportSchema.safeParse({
    reviewId: form.get("reviewId"),
    reason: form.get("reason"),
    details: form.get("details") ?? "",
    name: form.get("name") ?? "",
    email: String(form.get("email") ?? "").trim(),
    truth: form.get("truth"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const shop = await front();
  const ip = clientIp((await headers()).get("x-real-ip"));
  if (ip && takeToken(`review-report:${shop.shop.shopId}:${ip}`, 10, Date.now(), HOUR) !== true)
    return { error: "Zu viele Meldungen in kurzer Zeit. Bitte versuche es später noch einmal." };
  const { reviewId, reason, details, name, email } = parsed.data;
  try {
    await withTenant(db, shop.shop.tenantId, (tx) =>
      reportReview(tx, shop.shop.tenantId, reviewId, {
        reason,
        details,
        name,
        email: email || null,
      }),
    );
  } catch (error) {
    if (error instanceof ReviewError) return { error: error.message };
    throw error;
  }
  return { ok: true };
}

/* ------------------------------ Kundenfragen (R4) ------------------------------ */

export type QuestionState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Eingaben zurück ins Formular, wenn etwas nicht passt */
  values?: { question: string; name: string; email: string };
};

const questionSchema = z.object({
  productId: z.uuid(),
  question: z
    .string()
    .trim()
    .min(QUESTION_MIN, `Bitte schreib mindestens ${QUESTION_MIN} Zeichen.`)
    .max(QUESTION_MAX, `Höchstens ${QUESTION_MAX} Zeichen.`),
  name: z.string().trim().min(2, "Bitte gib deinen Namen an.").max(80, "Höchstens 80 Zeichen."),
  email: z.email("Bitte gib eine gültige E-Mail-Adresse an.").max(200),
  terms: z.literal("on", "Bitte stimme den Bedingungen zu."),
});

/** Frage zum Artikel stellen – erst nach Bestätigung per Mail sieht der Händler sie */
export async function askQuestionAction(
  _prev: QuestionState,
  form: FormData,
): Promise<QuestionState> {
  // Ausgefülltes Fangfeld: so tun, als wäre alles gut
  if (String(form.get("website") ?? "") !== "") return { ok: true };
  const values = {
    question: String(form.get("question") ?? "").slice(0, QUESTION_MAX),
    name: String(form.get("name") ?? "").slice(0, 80),
    email: String(form.get("email") ?? "").slice(0, 200),
  };
  const parsed = questionSchema.safeParse({
    productId: form.get("productId"),
    question: form.get("question") ?? "",
    name: form.get("name") ?? "",
    email: String(form.get("email") ?? "").trim(),
    terms: form.get("terms"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Bitte prüfe die markierten Felder.", fieldErrors, values };
  }
  const shop = await front();
  const { tenantId, shopId } = shop.shop;
  const data = parsed.data;
  const ip = clientIp((await headers()).get("x-real-ip"));
  const byIp = ip ? takeToken(`question:${shopId}:ip:${ip}`, 10, Date.now(), HOUR) : true;
  const byMail = takeToken(
    `question:${shopId}:mail:${data.email.toLowerCase()}`,
    3,
    Date.now(),
    HOUR,
  );
  if (byIp !== true || byMail !== true)
    return {
      error: "Zu viele Fragen in kurzer Zeit. Bitte versuche es später noch einmal.",
      values,
    };
  const saved = await withTenant(db, tenantId, async (tx) => {
    if (!(await getReviewSettings(tx)).enabled) return "off" as const;
    const [product] = await tx
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(and(eq(schema.products.id, data.productId), eq(schema.products.active, true)));
    if (!product) return "gone" as const;
    await submitQuestion(tx, tenantId, {
      productId: product.id,
      email: data.email,
      name: data.name,
      question: data.question,
    });
    return "ok" as const;
  });
  if (saved === "off") return { error: "Fragen sind in diesem Shop gerade aus." };
  if (saved === "gone") return { error: "Diesen Artikel gibt es nicht mehr." };
  return { ok: true };
}

/** Frage bestätigen per Knopf (nicht schon beim Öffnen des Links) */
export async function confirmQuestionAction(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const shop = await front();
  const base = (await headers()).get("x-shop-base") ?? "";
  if (!/^[\w-]{20,64}$/.test(token)) redirect(`${base}/`);
  const result = await withTenant(db, shop.shop.tenantId, (tx) => confirmQuestion(tx, token));
  if (!result) redirect(`${base}/bewertungen/frage/${token}`);
  redirect(`${base}/produkt/${result.productSlug}?reiter=fragen&bewertung=frage#bewertungen`);
}
