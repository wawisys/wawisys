import {
  createCustomer,
  customerEmailTaken,
  getCustomerGroup,
  listCustomers,
  setCustomerGroup,
  withTenant,
} from "@wawisys/db";
import { apiError, apiJson, authenticate, paging, readJson } from "@/lib/api/context";
import { customerSchema, toAddress, zodDetails } from "@/lib/api/schemas";
import { customerJson } from "@/lib/api/serialize";
import { db } from "@/lib/db";

const UNKNOWN_GROUP = "Die Kundengruppe (group_id) gibt es nicht.";

/** GET /api/v1/customers?q=&member=&limit=&offset= */
export async function GET(request: Request) {
  const ctx = await authenticate(request, "customers:read");
  if (ctx instanceof Response) return ctx;
  const url = new URL(request.url);
  const { limit, offset } = paging(url);
  const rows = await withTenant(db, ctx.tenantId, (tx) =>
    listCustomers(tx, url.searchParams.get("q") ?? undefined, limit, offset, {
      members: url.searchParams.get("member") === "true",
    }),
  );
  return apiJson({ data: rows.map(customerJson), limit, offset });
}

/** POST /api/v1/customers */
export async function POST(request: Request) {
  const ctx = await authenticate(request, "customers:write");
  if (ctx instanceof Response) return ctx;
  const parsed = customerSchema.safeParse(await readJson(request));
  if (!parsed.success)
    return apiError(422, "invalid", "Ungültige Eingabe.", zodDetails(parsed.error));
  const b = parsed.data;
  if (!b.email && !b.last_name && !b.company) {
    return apiError(422, "invalid", "email, last_name oder company angeben.");
  }
  const created = await withTenant(db, ctx.tenantId, async (tx) => {
    if (b.email && (await customerEmailTaken(tx, b.email))) return null;
    if (b.group_id && !(await getCustomerGroup(tx, b.group_id))) return "group" as const;
    const customer = await createCustomer(tx, ctx.tenantId, {
      email: b.email ?? null,
      firstName: b.first_name ?? "",
      lastName: b.last_name ?? "",
      company: b.company ?? null,
      phone: b.phone ?? null,
      billingAddress: toAddress(b.billing_address),
      shippingAddress: toAddress(b.shipping_address),
      note: b.note ?? "",
    });
    if (!b.group_id) return customer;
    await setCustomerGroup(tx, customer.id, b.group_id);
    return { ...customer, customerGroupId: b.group_id };
  });
  if (created === "group") return apiError(422, "invalid", UNKNOWN_GROUP);
  return created
    ? apiJson({ data: customerJson(created) }, 201)
    : apiError(409, "conflict", "Diese E-Mail-Adresse gehört schon zu einem Kunden.");
}
