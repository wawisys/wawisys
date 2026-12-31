import { listCategories, withTenant } from "@wawisys/db";
import { categoryJson } from "@/lib/api/categories";
import { apiJson, authenticate } from "@/lib/api/context";
import { db } from "@/lib/db";

/** GET /api/v1/categories – alle Kategorien in Shop-Reihenfolge, mit Einleitung und Text (Q11) */
export async function GET(request: Request) {
  const ctx = await authenticate(request, "products:read");
  if (ctx instanceof Response) return ctx;
  const rows = await withTenant(db, ctx.tenantId, (tx) => listCategories(tx));
  return apiJson({ data: rows.map(categoryJson) });
}
