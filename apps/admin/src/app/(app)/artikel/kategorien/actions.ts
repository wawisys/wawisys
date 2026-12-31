"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  CATEGORY_INTRO_MAX,
  CATEGORY_TEXT_MAX,
  createCategory,
  deleteCategory,
  renameCategory,
  setCategoryMembersOnly,
  setCategoryTexts,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export interface CategoryState {
  error?: string;
  saved?: boolean;
}

const nameSchema = z
  .string()
  .trim()
  .min(2, "Mindestens 2 Zeichen.")
  .max(80, "Höchstens 80 Zeichen.");

export async function createCategoryAction(
  _prev: CategoryState,
  form: FormData,
): Promise<CategoryState> {
  const { tenant } = await requirePermission("products:write");
  const name = nameSchema.safeParse(form.get("name"));
  if (!name.success) return { error: name.error.issues[0]?.message };
  await withTenant(db, tenant.tenantId, (tx) => createCategory(tx, tenant.tenantId, name.data));
  revalidatePath("/artikel/kategorien");
  return {};
}

export async function renameCategoryAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse(form.get("id"));
  const name = nameSchema.safeParse(form.get("name"));
  if (!id.success || !name.success) return;
  await withTenant(db, tenant.tenantId, (tx) => renameCategory(tx, id.data, name.data));
  revalidatePath("/artikel/kategorien");
}

/** Nur für Mitglieder (S8) ein- oder ausschalten */
export async function membersOnlyCategoryAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const membersOnly = form.get("membersOnly") === "1";
  await withTenant(db, tenant.tenantId, (tx) => setCategoryMembersOnly(tx, id.data, membersOnly));
  revalidatePath("/artikel/kategorien");
}

export async function deleteCategoryAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => deleteCategory(tx, id.data));
  revalidatePath("/artikel/kategorien");
  revalidatePath("/artikel");
}

const textsSchema = z.object({
  id: z.uuid("Unbekannte Kategorie."),
  name: nameSchema,
  intro: z
    .string()
    .trim()
    .max(CATEGORY_INTRO_MAX, `Einleitung höchstens ${CATEGORY_INTRO_MAX} Zeichen.`),
  description: z
    .string()
    .trim()
    .max(CATEGORY_TEXT_MAX, `Text höchstens ${CATEGORY_TEXT_MAX.toLocaleString("de-DE")} Zeichen.`),
});

/** Kategorie bearbeiten (Sprint Q11): Name, Einleitung oben, Text unter den Artikeln */
export async function saveCategoryAction(
  _prev: CategoryState,
  form: FormData,
): Promise<CategoryState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = textsSchema.safeParse({
    id: form.get("id"),
    name: form.get("name"),
    intro: form.get("intro") ?? "",
    description: form.get("description") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { id, ...texts } = parsed.data;
  const saved = await withTenant(db, tenant.tenantId, (tx) => setCategoryTexts(tx, id, texts));
  if (!saved) return { error: "Diese Kategorie gibt es nicht mehr." };
  revalidatePath("/artikel/kategorien");
  revalidatePath(`/artikel/kategorien/${id}`);
  revalidatePath("/seo");
  return { saved: true };
}
