import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/session";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "Neuer Kunde" };

export default async function NewCustomerPage() {
  await requirePermission("customers:write");
  return (
    <>
      <PageHeader title="Neuer Kunde" />
      <CustomerForm
        initial={{
          email: "",
          firstName: "",
          lastName: "",
          company: "",
          phone: "",
          billingAddress: null,
          shippingAddress: null,
          note: "",
        }}
      />
    </>
  );
}
