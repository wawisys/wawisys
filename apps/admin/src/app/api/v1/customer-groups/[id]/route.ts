import { z } from "zod";
import { CustomerGroupError, getCustomerGroup, saveCustomerGroup, withTenant } from "@wawisys/db";
import { apiError, apiJson, authenticate, readJson } from "@/lib/api/context";
import { customerGroupPatchSchema, zodDetails } from "@/lib/api/schemas";
import { customerGroupJson } from "@/lib/api/serialize";
import { db } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

const notFound = () => apiError(404, "not_found", "Kundengruppe nicht gefunden.");

/** GET /api/v1/customer-groups/{id} */
export async function GET(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "customers:read");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  const group = id.success
    ? await withTenant(db, ctx.tenantId, (tx) => getCustomerGroup(tx, id.data))
    : null;
  return group ? apiJson({ data: customerGroupJson(group) }) : notFound();
}

/** PATCH /api/v1/customer-groups/{id} – nur übergebene Felder ändern */
export async function PATCH(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "customers:write");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return notFound();
  const parsed = customerGroupPatchSchema.safeParse(await readJson(request));
  if (!parsed.success)
    return apiError(422, "invalid", "Ungültige Eingabe.", zodDetails(parsed.error));
  const b = parsed.data;
  try {
    const group = await withTenant(db, ctx.tenantId, async (tx) => {
      const current = await getCustomerGroup(tx, id.data);
      if (!current) return null;
      await saveCustomerGroup(
        tx,
        ctx.tenantId,
        {
          name: b.name ?? current.name,
          percent: b.percent ?? current.percent,
          showNet: b.show_net ?? current.showNet,
        },
        current.id,
      );
      return getCustomerGroup(tx, current.id);
    });
    return group ? apiJson({ data: customerGroupJson(group) }) : notFound();
  } catch (error) {
    if (error instanceof CustomerGroupError) return apiError(409, "conflict", error.message);
    throw error;
  }
}
