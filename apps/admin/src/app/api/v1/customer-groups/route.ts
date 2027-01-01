import {
  CustomerGroupError,
  getCustomerGroup,
  listCustomerGroups,
  saveCustomerGroup,
  withTenant,
} from "@wawisys/db";
import { apiError, apiJson, authenticate, readJson } from "@/lib/api/context";
import { customerGroupSchema, zodDetails } from "@/lib/api/schemas";
import { customerGroupJson } from "@/lib/api/serialize";
import { db } from "@/lib/db";

/** GET /api/v1/customer-groups – alle Kundengruppen (Sprint C17) */
export async function GET(request: Request) {
  const ctx = await authenticate(request, "customers:read");
  if (ctx instanceof Response) return ctx;
  const groups = await withTenant(db, ctx.tenantId, (tx) => listCustomerGroups(tx));
  return apiJson({ data: groups.map(customerGroupJson) });
}

/** POST /api/v1/customer-groups */
export async function POST(request: Request) {
  const ctx = await authenticate(request, "customers:write");
  if (ctx instanceof Response) return ctx;
  const parsed = customerGroupSchema.safeParse(await readJson(request));
  if (!parsed.success)
    return apiError(422, "invalid", "Ungültige Eingabe.", zodDetails(parsed.error));
  const { name, percent, show_net } = parsed.data;
  try {
    const group = await withTenant(db, ctx.tenantId, async (tx) =>
      getCustomerGroup(
        tx,
        await saveCustomerGroup(tx, ctx.tenantId, { name, percent, showNet: show_net }),
      ),
    );
    return apiJson({ data: customerGroupJson(group!) }, 201);
  } catch (error) {
    if (error instanceof CustomerGroupError) return apiError(409, "conflict", error.message);
    throw error;
  }
}
