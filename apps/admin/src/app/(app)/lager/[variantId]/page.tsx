import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  getProduct,
  listMovements,
  listWarehouses,
  warehouseStockFor,
  schema,
  stockForVariants,
  variantLabel,
  withTenant,
  eq,
} from "@wawisys/db";
import { Badge, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { StockButton } from "@/components/stock-sheet";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { stocksFor } from "@/lib/warehouses";
import { STOCK_REASON_LABELS } from "../rules";
import { MinStockInput } from "./min-stock-input";

export const metadata: Metadata = { title: "Lagerjournal" };

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

export default async function JournalPage({ params }: { params: Promise<{ variantId: string }> }) {
  const { tenant } = await requirePermission("stock:read");
  const id = z.uuid().safeParse((await params).variantId);
  if (!id.success) notFound();
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const [variant] = await tx
      .select()
      .from(schema.variants)
      .where(eq(schema.variants.id, id.data));
    if (!variant) return null;
    const product = await getProduct(tx, variant.productId);
    return {
      variant,
      product: product!,
      onHand: (await stockForVariants(tx, [variant.id])).get(variant.id) ?? 0,
      perWarehouse: (await warehouseStockFor(tx, [variant.id])).get(variant.id),
      warehouses: await listWarehouses(tx, tenant.tenantId),
      movements: await listMovements(tx, variant.id, 200),
    };
  });
  if (!data) notFound();
  const { variant, product, onHand, movements, warehouses } = data;
  const stocks = stocksFor(warehouses, data.perWarehouse);
  const multi = warehouses.length > 1;
  const label = variantLabel(variant.optionValues, product.options);
  const low = variant.minStock !== null && onHand <= variant.minStock;

  return (
    <>
      <PageHeader title="Lagerjournal">
        <StockButton
          target={{
            variantId: variant.id,
            title: product.title,
            label,
            sku: variant.sku,
            onHand,
            stocks,
          }}
        />
      </PageHeader>
      <div className="space-y-4">
        <Card className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <div className="min-w-0">
            <Link href={`/artikel/${product.id}`} className="font-medium hover:underline">
              {product.title}
            </Link>
            <p className="text-sm text-muted">
              {label ? `${label} · ` : ""}
              <span className="font-mono">{variant.sku}</span>
            </p>
          </div>
          <div>
            <p className="text-sm text-muted">{multi ? "Im Shop verfügbar" : "Bestand"}</p>
            <p className="flex items-center gap-2">
              <span className="font-mono text-3xl font-semibold">{onHand}</span>
              {onHand === 0 ? (
                <Badge tone="danger">leer</Badge>
              ) : low ? (
                <Badge tone="warning">niedrig</Badge>
              ) : null}
            </p>
          </div>
          <MinStockInput variantId={variant.id} value={variant.minStock} />
        </Card>

        {multi ? (
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {stocks.map((w) => {
                const info = warehouses.find((x) => x.id === w.id)!;
                return (
                  <li key={w.id} className="flex min-h-11 items-center gap-3 px-4 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {w.name}
                      {info.isDefault ? <span className="text-muted"> · Standard</span> : null}
                      {info.sellable ? null : <span className="text-muted"> · nicht im Shop</span>}
                    </span>
                    <span className="font-mono font-semibold">{w.onHand}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}

        <Card className="p-0 sm:p-0">
          {movements.length === 0 ? (
            <p className="p-4 text-center text-muted">Noch keine Buchungen.</p>
          ) : (
            <ul className="divide-y divide-border">
              {movements.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                  <span
                    className={`w-16 shrink-0 text-right font-mono font-semibold ${m.quantity > 0 ? "text-success" : "text-danger"}`}
                  >
                    {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {STOCK_REASON_LABELS[m.reason]}
                      {multi ? (
                        <span className="font-normal text-muted"> · {m.warehouseName}</span>
                      ) : null}
                    </p>
                    <p className="truncate text-sm text-muted">
                      {dateFormat.format(m.createdAt)}
                      {m.createdByName ? ` · ${m.createdByName}` : ""}
                      {m.note ? ` · ${m.note}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
