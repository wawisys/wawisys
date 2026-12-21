import type { Metadata } from "next";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/session";
import { SupplierForm } from "../../forms";

export const metadata: Metadata = { title: "Neuer Lieferant" };

export default async function NewSupplierPage() {
  await requirePermission("purchasing:write");
  return (
    <>
      <PageHeader title="Neuer Lieferant" />
      <Card>
        <SupplierForm />
      </Card>
    </>
  );
}
