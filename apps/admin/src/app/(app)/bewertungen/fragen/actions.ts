"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  deleteReviewQuestion,
  inArray,
  REVIEW_QUESTION_KINDS,
  ReviewQuestionError,
  saveReviewQuestion,
  schema,
  withTenant,
  type ReviewQuestionKind,
} from "@wawisys/db";
import type { FormState } from "../../../(auth)/actions";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

const questionSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  kind: z.enum(
    Object.keys(REVIEW_QUESTION_KINDS) as [ReviewQuestionKind, ...ReviewQuestionKind[]],
    "Bitte die Art der Frage wählen.",
  ),
  label: z
    .string()
    .trim()
    .min(1, "Bitte die Frage eingeben.")
    .max(80, "Frage: höchstens 80 Zeichen."),
  options: z.string().max(2000),
  required: z.boolean(),
  active: z.boolean(),
  position: z.coerce
    .number({ error: "Reihenfolge: eine Zahl von 0 bis 999." })
    .int("Reihenfolge: eine Zahl von 0 bis 999.")
    .min(0, "Reihenfolge: eine Zahl von 0 bis 999.")
    .max(999, "Reihenfolge: eine Zahl von 0 bis 999."),
  categoryIds: z.array(z.uuid()).max(100),
});

/** Frage anlegen oder ändern */
export async function saveQuestionAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("reviews:write");
  const parsed = questionSchema.safeParse({
    id: form.get("id") ?? "",
    kind: form.get("kind"),
    label: form.get("label") ?? "",
    options: form.get("options") ?? "",
    required: form.get("required") === "on",
    active: form.get("active") === "on",
    position: form.get("position") || 0,
    categoryIds: form.getAll("categoryIds"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { id, ...input } = parsed.data;
  try {
    await withTenant(db, tenant.tenantId, async (tx) => {
      // Nur eigene Kategorien
      const own = input.categoryIds.length
        ? await tx
            .select({ id: schema.categories.id })
            .from(schema.categories)
            .where(inArray(schema.categories.id, input.categoryIds))
        : [];
      await saveReviewQuestion(tx, tenant.tenantId, id || null, {
        ...input,
        categoryIds: own.map((c) => c.id),
      });
    });
  } catch (error) {
    if (error instanceof ReviewQuestionError) return { error: error.message };
    throw error;
  }
  revalidatePath("/bewertungen/fragen");
  return { notice: id ? "Gespeichert." : "Frage angelegt." };
}

/** Frage löschen – die Antworten darauf verschwinden mit */
export async function deleteQuestionAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("reviews:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => deleteReviewQuestion(tx, id.data));
  revalidatePath("/bewertungen/fragen");
}
