"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  answerQuestion,
  deleteQuestion,
  hideQuestion,
  QUESTION_ANSWER_MAX,
  QuestionError,
  restoreQuestion,
  withTenant,
} from "@wawisys/db";
import type { FormState } from "../../../(auth)/actions";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* Kundenfragen zum Artikel (Sprint R4): antworten, verbergen, wieder zeigen, löschen */

const PATH = "/bewertungen/kundenfragen";

const answerSchema = z.object({
  id: z.uuid(),
  answer: z
    .string()
    .trim()
    .max(QUESTION_ANSWER_MAX, `Die Antwort darf höchstens ${QUESTION_ANSWER_MAX} Zeichen haben.`),
  notify: z.boolean(),
});

/** Antworten (erscheint dann im Shop); leer speichern nimmt die Frage wieder aus dem Shop */
export async function answerQuestionAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("reviews:write");
  const parsed = answerSchema.safeParse({
    id: form.get("id"),
    answer: form.get("answer") ?? "",
    notify: form.get("notify") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { id, answer, notify } = parsed.data;
  let result: "answered" | "removed";
  try {
    result = await withTenant(db, tenant.tenantId, (tx) =>
      answerQuestion(tx, id, answer, { notify }),
    );
  } catch (error) {
    if (error instanceof QuestionError) return { error: error.message };
    throw error;
  }
  revalidatePath(PATH);
  if (result === "removed") return { notice: "Antwort entfernt – die Frage ist wieder offen." };
  return { notice: notify ? "Antwort gespeichert, Mail folgt." : "Antwort gespeichert." };
}

const moderateSchema = z.discriminatedUnion(
  "action",
  [
    z.object({
      action: z.literal("hide"),
      id: z.uuid(),
      reason: z.string().trim().min(1, "Bitte einen Grund wählen.").max(200),
    }),
    z.object({ action: z.literal("restore"), id: z.uuid() }),
    z.object({ action: z.literal("delete"), id: z.uuid() }),
  ],
  { error: "Unbekannte Aktion." },
);

/** Verbergen (mit Grund), wieder zeigen oder löschen */
export async function moderateQuestionAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("reviews:write");
  const parsed = moderateSchema.safeParse({
    action: form.get("action"),
    id: form.get("id"),
    reason: form.get("reason") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const input = parsed.data;
  try {
    await withTenant(db, tenant.tenantId, async (tx) => {
      if (input.action === "hide") await hideQuestion(tx, input.id, input.reason);
      else if (input.action === "restore") await restoreQuestion(tx, input.id);
      else await deleteQuestion(tx, input.id);
    });
  } catch (error) {
    if (error instanceof QuestionError) return { error: error.message };
    throw error;
  }
  revalidatePath(PATH);
  return {
    notice:
      input.action === "hide"
        ? "Verborgen."
        : input.action === "restore"
          ? "Wieder sichtbar."
          : "Gelöscht.",
  };
}
