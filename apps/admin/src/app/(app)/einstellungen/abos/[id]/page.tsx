import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  getSellingPlan,
  giftOptions,
  listCategories,
  listPlanAssignments,
  listProducts,
  planVariantChoices,
  withTenant,
} from "@wawisys/db";
import { Alert, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { deletePlanAction } from "../actions";
import { PlanForm } from "../forms";

export const metadata: Metadata = { title: "Abo-Plan" };

export default async function EditPlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ neu?: string }>;
}) {
  const { tenant } = await requirePermission("subscriptions:write");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const plan = await getSellingPlan(tx, id.data);
    if (!plan) return null;
    return {
      plan,
      assignments: await listPlanAssignments(tx, plan.id),
      products: await listProducts(tx, {}, { limit: 2000 }),
      categories: await listCategories(tx),
      gifts: await giftOptions(tx),
      variantChoices: await planVariantChoices(tx),
    };
  });
  if (!data) notFound();
  const { plan, assignments, products, categories, gifts, variantChoices } = data;
  const assigned = new Map(assignments.map((a) => [`${a.kind}:${a.id}`, a]));
  const flags = await searchParams;

  return (
    <>
      <PageHeader title={plan.name} />
      <div className="space-y-6">
        {flags.neu === "1" ? <Alert tone="success">Abo-Plan angelegt.</Alert> : null}
        <Card>
          <PlanForm
            gifts={gifts}
            plan={plan}
            categories={categories.map((c) => ({
              id: c.id,
              label: c.name,
              assigned: assigned.has(`category:${c.id}`),
            }))}
            products={products.map((p) => ({
              id: p.id,
              label: p.title,
              assigned: assigned.has(`product:${p.id}`),
              subscriptionOnly: p.subscriptionOnly,
              variants: variantChoices.get(p.id)?.map((v) => ({
                ...v,
                assigned: assigned.has(`variant:${v.id}`),
              })),
            }))}
          />
        </Card>
        <form action={deletePlanAction}>
          <input type="hidden" name="id" value={plan.id} />
          <ConfirmButton
            variant="ghost"
            className="text-danger"
            question={`Abo-Plan „${plan.name}“ löschen? Laufende Abos behalten ihre Bedingungen, neue Abschlüsse sind nicht mehr möglich.`}
          >
            Abo-Plan löschen
          </ConfirmButton>
        </form>
      </div>
    </>
  );
}
