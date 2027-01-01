import { z } from "zod";
import {
  customerEmailTaken,
  getCustomer,
  getCustomerGroup,
  setCustomerGroup,
  updateCustomer,
  withTenant,
} from "@wawisys/db";
import { apiError, apiJson, authenticate, readJson } from "@/lib/api/context";
import { customerSchema, toAddress, zodDetails } from "@/lib/api/schemas";
import { customerJson } from "@/lib/api/serialize";
import { db } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

/** GET /api/v1/customers/{id} */
export async function GET(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "customers:read");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  const customer = id.success
    ? await withTenant(db, ctx.tenantId, (tx) => getCustomer(tx, id.data))
    : null;
  return customer
    ? apiJson({ data: customerJson(customer) })
    : apiError(404, "not_found", "Kunde nicht gefunden.");
}

/** PATCH /api/v1/customers/{id} – nur übergebene Felder ändern */
export async function PATCH(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "customers:write");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return apiError(404, "not_found", "Kunde nicht gefunden.");
  const parsed = customerSchema.safeParse(await readJson(request));
  if (!parsed.success)
    return apiError(422, "invalid", "Ungültige Eingabe.", zodDetails(parsed.error));
  const b = parsed.data;
  const result = await withTenant(db, ctx.tenantId, async (tx) => {
    const current = await getCustomer(tx, id.data);
    if (!current) return "missing" as const;
    if (b.email && (await customerEmailTaken(tx, b.email, current.id))) return "taken" as const;
    if (b.group_id && !(await getCustomerGroup(tx, b.group_id))) return "group" as const;
    await updateCustomer(tx, current.id, {
      email: b.email !== undefined ? b.email : current.email,
      firstName: b.first_name ?? current.firstName,
      lastName: b.last_name ?? current.lastName,
      company: b.company !== undefined ? b.company : current.company,
      phone: b.phone !== undefined ? b.phone : current.phone,
      billingAddress:
        b.billing_address !== undefined ? toAddress(b.billing_address) : current.billingAddress,
      shippingAddress:
        b.shipping_address !== undefined ? toAddress(b.shipping_address) : current.shippingAddress,
      note: b.note ?? current.note,
    });
    if (b.group_id !== undefined) await setCustomerGroup(tx, current.id, b.group_id);
    return getCustomer(tx, current.id);
  });
  if (result === "missing") return apiError(404, "not_found", "Kunde nicht gefunden.");
  if (result === "group")
    return apiError(422, "invalid", "Die Kundengruppe (group_id) gibt es nicht.");
  if (result === "taken")
    return apiError(409, "conflict", "Diese E-Mail-Adresse gehört schon zu einem Kunden.");
  return apiJson({ data: customerJson(result!) });
}
