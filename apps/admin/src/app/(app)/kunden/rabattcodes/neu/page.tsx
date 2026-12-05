import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/session";
import { DiscountForm } from "../discount-form";

export const metadata: Metadata = { title: "Neuer Rabattcode" };

export default async function NewDiscountCodePage() {
  await requirePermission("discounts:write");
  return (
    <>
      <Link
        href="/kunden/rabattcodes"
        className="mb-2 inline-flex min-h-11 items-center text-sm text-muted"
      >
        ← Rabattcodes
      </Link>
      <PageHeader title="Neuer Rabattcode" />
      <Card>
        <DiscountForm />
      </Card>
    </>
  );
}
