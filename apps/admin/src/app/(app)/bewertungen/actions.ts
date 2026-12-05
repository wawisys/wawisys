"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  bulkReviewAction as bulkReview,
  decideReports,
  eq,
  moderateReview,
  replyToReview,
  REVIEW_REPLY_MAX,
  REVIEW_TAG_MAX,
  ReviewError,
  saveReviewSettings,
  schema,
  withTenant,
  type BulkReviewAction,
} from "@wawisys/db";
import { removeImage } from "@wawisys/media";
import type { FormState } from "../../(auth)/actions";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";

const days = (message: string) =>
  z.coerce.number({ error: message }).int(message).min(1, message).max(60, message);

const settingsSchema = z.object({
  enabled: z.boolean(),
  whoCanReview: z.enum(["buyers", "everyone"], "Bitte wählen, wer bewerten darf."),
  publish: z.enum(["instant", "review"], "Bitte wählen, wann Bewertungen erscheinen."),
  requestsEnabled: z.boolean(),
  requestDelayDays: days("Tage nach Versand: 1 bis 60."),
  reminderDays: z.union([z.literal(""), days("Erinnerung: 1 bis 60 Tage oder leer.")]),
  thanksCodeId: z.union([z.literal(""), z.uuid()]),
  thanksScope: z.enum(["all", "photo"]),
  notifyMerchant: z.boolean(),
});

export async function saveReviewSettingsAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { tenant } = await requirePermission("reviews:write");
  const parsed = settingsSchema.safeParse({
    enabled: form.get("enabled") === "on",
    whoCanReview: form.get("whoCanReview"),
    publish: form.get("publish"),
    requestsEnabled: form.get("requestsEnabled") === "on",
    requestDelayDays: form.get("requestDelayDays"),
    reminderDays: form.get("reminder") === "on" ? form.get("reminderDays") : "",
    thanksCodeId: form.get("thanksCodeId") ?? "",
    thanksScope: form.get("thanksScope") ?? "photo",
    notifyMerchant: form.get("notifyMerchant") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { reminderDays, thanksCodeId, ...rest } = parsed.data;
  const error = await withTenant(db, tenant.tenantId, async (tx) => {
    // Dankeschön nur mit einem eigenen, aktiven Code
    if (thanksCodeId) {
      const [code] = await tx
        .select({ active: schema.discountCodes.active })
        .from(schema.discountCodes)
        .where(eq(schema.discountCodes.id, thanksCodeId));
      if (!code) return "Den Rabattcode gibt es nicht mehr.";
    }
    await saveReviewSettings(tx, tenant.tenantId, {
      ...rest,
      reminderDays: reminderDays === "" ? null : reminderDays,
      thanksCodeId: thanksCodeId || null,
    });
    return null;
  });
  if (error) return { error };
  revalidatePath("/bewertungen");
  revalidatePath("/einstellungen/bewertungen");
  return { notice: "Gespeichert." };
}

const moderateSchema = z.discriminatedUnion("status", [
  z.object({ id: z.uuid(), status: z.literal("published") }),
  z.object({
    id: z.uuid(),
    status: z.literal("hidden"),
    reason: z.string().trim().min(1, "Bitte einen Grund wählen.").max(200),
  }),
]);

/** Freigeben oder verbergen – verbergen nur mit sachlichem Grund (nicht wegen der Sterne) */
export async function moderateReviewAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("reviews:write");
  const parsed = moderateSchema.safeParse({
    id: form.get("id"),
    status: form.get("status"),
    reason: form.get("reason") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { id, ...action } = parsed.data;
  try {
    await withTenant(db, tenant.tenantId, (tx) => moderateReview(tx, id, action));
  } catch (error) {
    if (error instanceof ReviewError) return { error: error.message };
    throw error;
  }
  revalidatePath("/bewertungen");
  return { notice: action.status === "published" ? "Veröffentlicht." : "Verborgen." };
}

const replySchema = z.object({
  id: z.uuid(),
  reply: z
    .string()
    .trim()
    .max(REVIEW_REPLY_MAX, `Die Antwort darf höchstens ${REVIEW_REPLY_MAX} Zeichen haben.`),
  notify: z.boolean(),
});

/** Öffentlich antworten; leer speichern entfernt die Antwort */
export async function replyReviewAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("reviews:write");
  const parsed = replySchema.safeParse({
    id: form.get("id"),
    reply: form.get("reply") ?? "",
    notify: form.get("notify") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { id, reply, notify } = parsed.data;
  let result: "saved" | "removed";
  try {
    result = await withTenant(db, tenant.tenantId, (tx) =>
      replyToReview(tx, id, reply, { notify }),
    );
  } catch (error) {
    if (error instanceof ReviewError) return { error: error.message };
    throw error;
  }
  revalidatePath("/bewertungen");
  if (result === "removed") return { notice: "Antwort entfernt." };
  return { notice: notify ? "Antwort gespeichert, Mail folgt." : "Antwort gespeichert." };
}

const tag = z
  .string()
  .trim()
  .min(1, "Bitte ein Schlagwort angeben.")
  .max(REVIEW_TAG_MAX, `Schlagwort: höchstens ${REVIEW_TAG_MAX} Zeichen.`);

const bulkSchema = z.object({
  ids: z.array(z.uuid()).min(1, "Bitte mindestens eine Bewertung auswählen.").max(200),
  action: z.discriminatedUnion(
    "kind",
    [
      z.object({ kind: z.literal("publish") }),
      z.object({
        kind: z.literal("hide"),
        reason: z.string().trim().min(1, "Bitte einen Grund wählen.").max(200),
      }),
      z.object({ kind: z.literal("addTag"), tag }),
      z.object({ kind: z.literal("removeTag"), tag }),
      z.object({ kind: z.literal("delete") }),
    ],
    { error: "Bitte eine Aktion wählen." },
  ),
});

const DONE: Record<BulkReviewAction["kind"], string> = {
  publish: "veröffentlicht",
  hide: "verborgen",
  addTag: "mit Schlagwort versehen",
  removeTag: "ohne Schlagwort",
  delete: "gelöscht",
};

/** Massenaktion über die ausgewählten Bewertungen */
export async function bulkReviewsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("reviews:write");
  const kind = form.get("kind");
  const parsed = bulkSchema.safeParse({
    ids: form.getAll("ids"),
    action: {
      kind,
      reason: form.get("reason") ?? "",
      tag: (kind === "removeTag" ? form.get("removeTag") : form.get("tag")) ?? "",
    },
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { ids, action } = parsed.data;
  let result: Awaited<ReturnType<typeof bulkReview>>;
  try {
    result = await withTenant(db, tenant.tenantId, (tx) => bulkReview(tx, ids, action));
  } catch (error) {
    if (error instanceof ReviewError) return { error: error.message };
    throw error;
  }
  await Promise.all(
    result.removed.map((image) => removeImage(STORAGE_ROOT, image).catch(() => {})),
  );
  revalidatePath("/bewertungen");
  return {
    notice: `${result.count} ${result.count === 1 ? "Bewertung" : "Bewertungen"} ${DONE[action.kind]}.`,
  };
}

const decisionSchema = z.object({
  reviewId: z.uuid(),
  decision: z.discriminatedUnion(
    "action",
    [
      z.object({
        action: z.literal("keep"),
        note: z
          .string()
          .trim()
          .min(1, "Bitte die Entscheidung begründen.")
          .max(500, "Begründung: höchstens 500 Zeichen."),
      }),
      z.object({
        action: z.literal("hide"),
        reason: z.string().trim().min(1, "Bitte einen Grund wählen.").max(200),
      }),
    ],
    { error: "Bitte wählen: bleibt oder verbergen." },
  ),
});

/** Über die offenen Meldungen einer Bewertung entscheiden (DSA Art. 16) */
export async function decideReportAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("reviews:write");
  const parsed = decisionSchema.safeParse({
    reviewId: form.get("reviewId"),
    decision: {
      action: form.get("action"),
      note: form.get("note") ?? "",
      reason: form.get("reason") ?? "",
    },
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { reviewId, decision } = parsed.data;
  try {
    await withTenant(db, tenant.tenantId, (tx) => decideReports(tx, reviewId, decision));
  } catch (error) {
    if (error instanceof ReviewError) return { error: error.message };
    throw error;
  }
  revalidatePath("/bewertungen");
  return {
    notice:
      decision.action === "keep" ? "Entschieden: bleibt sichtbar." : "Entschieden: verborgen.",
  };
}
