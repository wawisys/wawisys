import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { berlinDay, getDiscountCode, withTenant } from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { DiscountForm } from "../discount-form";
import { DeleteDiscountCode } from "./delete-button";

export const metadata: Metadata = { title: "Rabattcode" };

export default async function DiscountCodePage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("discounts:write");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const code = await withTenant(db, tenant.tenantId, (tx) => getDiscountCode(tx, id));
  if (!code) notFound();
  return (
    <>
      <Link
        href="/kunden/rabattcodes"
        className="mb-2 inline-flex min-h-11 items-center text-sm text-muted"
      >
        ← Rabattcodes
      </Link>
      <PageHeader title={code.code} />
      <Card>
        <DiscountForm
          code={{
            id: code.id,
            code: code.code,
            kind: code.kind,
            value: code.value,
            minSubtotal: code.minSubtotal,
            startsOn: code.startsAt ? berlinDay(code.startsAt) : null,
            // gespeichert ist der Beginn des Folgetags
            endsOn: code.endsAt ? berlinDay(new Date(code.endsAt.getTime() - 1)) : null,
            usageLimit: code.usageLimit,
            perCustomerLimit: code.perCustomerLimit,
            firstOrderOnly: code.firstOrderOnly,
            active: code.active,
            subscriptionScope: code.subscriptionScope,
            subscriptionDeliveries: code.subscriptionDeliveries,
            redeemed: code.redemptions > 0,
          }}
        />
      </Card>
      {code.redemptions === 0 ? <DeleteDiscountCode id={code.id} /> : null}
    </>
  );
}
