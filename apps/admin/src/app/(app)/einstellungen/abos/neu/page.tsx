import type { Metadata } from "next";
import {
  giftOptions,
  listCategories,
  listProducts,
  planVariantChoices,
  withTenant,
} from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { PlanForm } from "../forms";

export const metadata: Metadata = { title: "Neuer Abo-Plan" };

export default async function NewPlanPage() {
  const { tenant } = await requirePermission("subscriptions:write");
  const { products, categories, gifts, variantChoices } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => ({
      products: await listProducts(tx, {}, { limit: 2000 }),
      categories: await listCategories(tx),
      gifts: await giftOptions(tx),
      variantChoices: await planVariantChoices(tx),
    }),
  );
  return (
    <>
      <PageHeader title="Neuer Abo-Plan" />
      <Card>
        <PlanForm
          gifts={gifts}
          categories={categories.map((c) => ({ id: c.id, label: c.name, assigned: false }))}
          products={products.map((p) => ({
            id: p.id,
            label: p.title,
            assigned: false,
            subscriptionOnly: p.subscriptionOnly,
            variants: variantChoices.get(p.id)?.map((v) => ({ ...v, assigned: false })),
          }))}
        />
      </Card>
    </>
  );
}
