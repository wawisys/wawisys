import type { Metadata } from "next";
import Link from "next/link";
import { berlinDay, manualSubscriptionOptions, withTenant } from "@wawisys/db";
import { SHIPPING_COUNTRIES } from "@wawisys/db/shipping";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { CreateForm } from "./create-form";

export const metadata: Metadata = { title: "Abo anlegen" };

/** Abo von Hand anlegen (Sprint S5), z. B. nach einem Telefonat */
export default async function NewSubscriptionPage() {
  const { tenant } = await requirePermission("subscriptions:write");
  const { variants } = await withTenant(db, tenant.tenantId, (tx) => manualSubscriptionOptions(tx));
  return (
    <>
      <PageHeader title="Abo anlegen" />
      <Card>
        {variants.length === 0 ? (
          <p className="text-sm text-muted">
            Kein Artikel ist einem aktiven Abo-Plan zugeordnet – oder Abos sind aus.{" "}
            <Link href="/einstellungen/abos" className="text-brand underline">
              Einstellungen → Abos
            </Link>
          </p>
        ) : (
          <CreateForm
            variants={variants}
            countries={Object.entries(SHIPPING_COUNTRIES)}
            today={berlinDay(new Date())}
          />
        )}
      </Card>
    </>
  );
}
