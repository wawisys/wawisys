import type { Metadata } from "next";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/session";
import { DiscountForm } from "../discount-form";

export const metadata: Metadata = { title: "Neuer Rabattcode" };

export default async function NewDiscountCodePage() {
  await requirePermission("discounts:write");
  return (
    <>
      <PageHeader title="Neuer Rabattcode" />
      <Card>
        <DiscountForm />
      </Card>
    </>
  );
}
