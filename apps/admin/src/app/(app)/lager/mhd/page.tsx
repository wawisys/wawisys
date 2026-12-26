import type { Metadata } from "next";
import Link from "next/link";
import {
  berlinToday,
  EXPIRY_WARNING_DAYS,
  listExpiringBatches,
  variantLabel,
  withTenant,
} from "@wawisys/db";
import { Alert, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { writeOffBatchAction } from "../actions";
import { BestBefore } from "../batch-badge";

/* MHD-Übersicht (Phase M2): was abgelaufen ist oder in 30 Tagen abläuft */

export const metadata: Metadata = { title: "MHD" };

export default async function ExpiryPage({
  searchParams,
}: {
  searchParams: Promise<{ ausgebucht?: string }>;
}) {
  const context = await requirePermission("stock:read");
  const write = allowed(context, "stock:write");
  const batches = await withTenant(db, context.tenant.tenantId, (tx) => listExpiringBatches(tx));
  const today = berlinToday();
  const { ausgebucht } = await searchParams;
  return (
    <>
      <SectionTabs section="artikel" current="lager" />
      <PageHeader title="MHD">
        <Link href="/lager" className="inline-flex min-h-11 items-center text-sm underline">
          Zum Lager
        </Link>
      </PageHeader>
      {ausgebucht ? (
        <Alert tone="success" className="mb-4">
          Charge ausgebucht – im Lagerjournal steht sie als Schwund.
        </Alert>
      ) : null}
      <p className="mb-4 max-w-2xl text-sm text-muted">
        Chargen mit Bestand, deren Mindesthaltbarkeitsdatum vorbei ist oder in den nächsten{" "}
        {EXPIRY_WARNING_DAYS} Tagen endet. Abgelaufene Chargen verkauft der Shop ab dem Tag nach dem
        MHD nicht mehr; sie bleiben im Lager, bis du sie ausbuchst.
      </p>
      {batches.length === 0 ? (
        <Card className="text-center text-muted">
          Nichts läuft in den nächsten {EXPIRY_WARNING_DAYS} Tagen ab.
        </Card>
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-border">
            {batches.map((b) => {
              const label = variantLabel(b.optionValues, b.productOptions);
              const expired = !b.counted;
              return (
                <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Link href={`/lager/chargen/${b.id}`} className="min-w-0 flex-1">
                    <span className="block font-medium hover:underline">
                      {b.productTitle}
                      {label ? <span className="font-normal text-muted"> · {label}</span> : null}
                    </span>
                    <span className="block text-sm text-muted">
                      Charge <span className="font-mono">{b.number}</span> ·{" "}
                      <span className="font-mono">{b.sku}</span> · {b.warehouseName}
                    </span>
                  </Link>
                  <BestBefore value={b.bestBefore} today={today} blocked={Boolean(b.blockedAt)} />
                  <span className="w-12 text-right font-mono font-semibold">{b.onHand}</span>
                  {write && expired ? (
                    <form action={writeOffBatchAction}>
                      <input type="hidden" name="batchId" value={b.id} />
                      <input type="hidden" name="back" value="/lager/mhd" />
                      <ConfirmButton
                        variant="secondary"
                        question={`${b.onHand} Stück der Charge ${b.number} als Schwund ausbuchen?`}
                      >
                        Ausbuchen
                      </ConfirmButton>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
