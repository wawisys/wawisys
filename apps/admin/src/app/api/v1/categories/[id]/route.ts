import { z } from "zod";
import { getCategory, setCategoryTexts, withTenant } from "@wawisys/db";
import { categoryJson, categoryPatchSchema } from "@/lib/api/categories";
import { apiError, apiJson, authenticate, readJson } from "@/lib/api/context";
import { zodDetails } from "@/lib/api/schemas";
import { db } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

/** GET /api/v1/categories/{id} (Q11) */
export async function GET(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "products:read");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  const category = id.success
    ? await withTenant(db, ctx.tenantId, (tx) => getCategory(tx, id.data))
    : null;
  return category
    ? apiJson({ data: categoryJson(category) })
    : apiError(404, "not_found", "Kategorie nicht gefunden.");
}

/** PATCH /api/v1/categories/{id} – Name, Einleitung und/oder Text; leerer Text = keiner (Q11) */
export async function PATCH(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "products:write");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return apiError(404, "not_found", "Kategorie nicht gefunden.");
  const parsed = categoryPatchSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success)
    return apiError(
      422,
      "invalid",
      parsed.error.issues[0]?.message ?? "Ungültige Eingabe.",
      zodDetails(parsed.error),
    );
  const saved = await withTenant(db, ctx.tenantId, (tx) =>
    setCategoryTexts(tx, id.data, parsed.data),
  );
  return saved
    ? apiJson({ data: categoryJson(saved) })
    : apiError(404, "not_found", "Kategorie nicht gefunden.");
}
