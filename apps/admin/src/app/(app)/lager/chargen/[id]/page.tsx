import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { batchRecall, berlinToday, getBatch, variantLabel, withTenant } from "@wawisys/db";
import { Alert, Badge, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { formatDate } from "@/components/order-badges";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { writeOffBatchAction } from "../../actions";
import { BestBefore } from "../../batch-badge";
import { BestBeforeForm } from "../../batch-forms";

/* Charge (Phase M2): Bestand, MHD und Rückverfolgung – wer hat Ware aus dieser Charge bekommen? */

export const metadata: Metadata = { title: "Charge" };

export default async function BatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ausgebucht?: string }>;
}) {
  const context = await requirePermission("stock:read");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const orders = allowed(context, "orders:read");
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const batch = await getBatch(tx, id.data);
    return batch ? { batch, recall: orders ? await batchRecall(tx, batch.id) : [] } : null;
  });
  if (!data) notFound();
  const { batch, recall } = data;
  const write = allowed(context, "stock:write");
  const today = berlinToday();
  const label = variantLabel(batch.optionValues, batch.productOptions);
  const pieces = recall.reduce((n, r) => n + r.quantity, 0);
  const { ausgebucht } = await searchParams;
  return (
    <>
      <PageHeader title={`Charge ${batch.number}`}>
        <Link
          href={`/lager/${batch.variantId}`}
          className="inline-flex min-h-11 items-center text-sm underline"
        >
          Zum Lagerjournal
        </Link>
      </PageHeader>
      {ausgebucht ? (
        <Alert tone="success" className="mb-4">
          Restbestand ausgebucht – im Lagerjournal steht er als Schwund.
        </Alert>
      ) : null}
      <div className="space-y-4">
        <Card className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <div className="min-w-0">
            <p className="font-medium">
              {batch.productTitle}
              {label ? <span className="font-normal text-muted"> · {label}</span> : null}
            </p>
            <p className="text-sm text-muted">
              <span className="font-mono">{batch.sku}</span> · {batch.warehouseName}
            </p>
          </div>
          <div>
            <p className="text-sm text-muted">MHD</p>
            <BestBefore value={batch.bestBefore} today={today} />
          </div>
          <div>
            <p className="text-sm text-muted">Bestand</p>
            <p className="font-mono text-3xl font-semibold">{batch.onHand}</p>
          </div>
        </Card>

        {write ? (
          <Card className="space-y-4">
            <BestBeforeForm
              batchId={batch.id}
              value={batch.bestBefore ? batch.bestBefore.split("-").reverse().join(".") : ""}
            />
            {batch.onHand > 0 ? (
              <form action={writeOffBatchAction}>
                <input type="hidden" name="batchId" value={batch.id} />
                <input type="hidden" name="back" value={`/lager/chargen/${batch.id}`} />
                <ConfirmButton
                  variant="secondary"
                  question={`${batch.onHand} Stück der Charge ${batch.number} als Schwund ausbuchen?`}
                >
                  Restbestand ausbuchen
                </ConfirmButton>
              </form>
            ) : null}
          </Card>
        ) : null}

        {orders ? (
          <Card className="space-y-3">
            <div>
              <h2 className="font-semibold">Rückverfolgung</h2>
              <p className="text-sm text-muted">
                {recall.length === 0
                  ? "Aus dieser Charge ist noch nichts verkauft."
                  : `${pieces} Stück in ${recall.length} ${recall.length === 1 ? "Bestellung" : "Bestellungen"} – für einen Rückruf weißt du, wen du anschreiben musst.`}
              </p>
            </div>
            {recall.length > 0 ? (
              <ul className="divide-y divide-border">
                {recall.map((r) => (
                  <li key={r.orderId}>
                    <Link
                      href={`/bestellungen/${r.orderId}`}
                      className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2"
                    >
                      <span className="font-mono font-medium">{r.number}</span>
                      <span className="min-w-0 flex-1 text-sm">
                        {r.shippingAddress.name}
                        <span className="block text-muted">
                          {r.email} · {formatDate(r.createdAt)}
                          {r.shippedAt ? " · versendet" : ""}
                        </span>
                      </span>
                      {r.test ? <Badge tone="warning">Test</Badge> : null}
                      <span className="font-mono font-semibold">{r.quantity} Stück</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        ) : null}
      </div>
    </>
  );
}
