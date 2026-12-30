import type { Metadata } from "next";
import { listCategories, schema, withTenant } from "@wawisys/db";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Neuer Artikel" };

export default async function NewProductPage() {
  const { tenant } = await requirePermission("products:write");
  const { categories, smallBusiness } = await withTenant(db, tenant.tenantId, async (tx) => {
    const [row] = await tx.select({ taxMode: schema.tenants.taxMode }).from(schema.tenants);
    return {
      categories: await listCategories(tx),
      smallBusiness: row?.taxMode === "small_business",
    };
  });
  return (
    <>
      <PageHeader title="Neuer Artikel" />
      <p className="-mt-4 mb-4 text-sm text-muted">
        Bilder kannst du nach dem ersten Speichern hinzufügen.
      </p>
      <ProductForm
        smallBusiness={smallBusiness}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        initial={{
          title: "",
          slug: "",
          description: "",
          brand: "",
          partNumbers: "",
          fitsModels: "",
          searchKeywords: "",
          categoryId: "",
          active: true,
          options: [],
          variants: [
            {
              optionValues: {},
              sku: "",
              ean: "",
              price: "",
              taxRate: smallBusiness ? 0 : 19,
              weight: "",
              content: "",
            },
          ],
        }}
      />
    </>
  );
}
