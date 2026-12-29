"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createCategory,
  deleteCategory,
  renameCategory,
  setCategoryMembersOnly,
  setCategoryMeta,
  withTenant,
} from "@wawisys/db";
import { META_DESCRIPTION_MAX, META_TITLE_MAX } from "@wawisys/db/catalog";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export interface CategoryState {
  error?: string;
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

const metaSchema = z.object({
  id: z.uuid(),
  metaTitle: z.string().trim().max(META_TITLE_MAX),
  metaDescription: z.string().trim().max(META_DESCRIPTION_MAX),
});

/** Titel und Beschreibung für Suchmaschinen */
export async function categoryMetaAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const parsed = metaSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const { id, ...meta } = parsed.data;
  await withTenant(db, tenant.tenantId, (tx) => setCategoryMeta(tx, id, meta));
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
