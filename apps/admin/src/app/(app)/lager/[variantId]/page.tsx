import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  getProduct,
  isSetVariant,
  listMovements,
  listReorderRules,
  listSuppliers,
  onOrderByVariant,
  suppliersOfVariant,
  listWarehouses,
  warehouseStockFor,
  binsFor,
  listBatches,
  listProductions,
  productionPreview,
  unbatchedStock,
  berlinToday,
  schema,
  stockForVariants,
  variantLabel,
  withTenant,
  eq,
  type ReorderRuleView,
} from "@wawisys/db";
import { formatPrice, formatPriceInput } from "@wawisys/db/catalog";
import { formatBestBefore } from "@wawisys/db/batches";
import { Badge, Button, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { StockButton } from "@/components/stock-sheet";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { stocksFor } from "@/lib/warehouses";
import { STOCK_REASON_LABELS } from "../rules";
import { removeSupplierItemAction } from "../../einkauf/actions";
import { ItemForm, TargetStockInput } from "../../einkauf/forms";
import { BatchTrackedForm } from "../batch-forms";
import { BestBefore } from "../batch-badge";
import { BinInput } from "./bin-input";
import { MinStockInput } from "./min-stock-input";
import { ProductionForm, ProductionList, type WarehousePreview } from "./production-form";

export const metadata: Metadata = { title: "Lagerjournal" };

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

export default async function JournalPage({ params }: { params: Promise<{ variantId: string }> }) {
  const context = await requirePermission("stock:read");
  const { tenant } = context;
  const purchasing = allowed(context, "purchasing:read");
  const purchasingWrite = allowed(context, "purchasing:write");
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
      bins: (await binsFor(tx, [variant.id])).get(variant.id) ?? new Map<string, string>(),
      batches: await listBatches(tx, variant.id),
      unbatched: await unbatchedStock(tx, variant.id),
      warehouses: await listWarehouses(tx, tenant.tenantId),
      movements: await listMovements(tx, variant.id, 200),
      // Fertigung: Rezept und Bestand je Lager, letzte Fertigungen
      production: product!.assembled
        ? {
            previews: await Promise.all(
              (await listWarehouses(tx, tenant.tenantId)).map(async (w) => ({
                name: w.name,
                ...(await productionPreview(tx, tenant.tenantId, variant.id, w.id)),
              })),
            ),
            rows: await listProductions(tx, variant.id),
          }
        : null,
      // Einkauf (Phase K): nicht für Sets, Vorproduziertes und nicht versendete Artikel
      purchase:
        purchasing &&
        product!.delivery === "ship" &&
        !product!.assembled &&
        !(await isSetVariant(tx, variant.id))
          ? {
              items: await suppliersOfVariant(tx, variant.id),
              onOrder: (await onOrderByVariant(tx, [variant.id])).get(variant.id) ?? 0,
              rule: allowed(context, "automations:approve")
                ? ((await listReorderRules(tx, { variantId: variant.id }))[0] ?? null)
                : undefined,
              suppliers: purchasingWrite ? await listSuppliers(tx, { activeOnly: true }) : [],
            }
          : null,
    };
  });
  if (!data) notFound();
  const { variant, product, onHand, movements, warehouses } = data;
  const stocks = stocksFor(warehouses, data.perWarehouse);
  const multi = warehouses.length > 1;
  const label = variantLabel(variant.optionValues, product.options);
  const low = variant.minStock !== null && onHand <= variant.minStock;
  const stockWrite = allowed(context, "stock:write");
  const today = berlinToday();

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
            batchTracked: product.batchTracked,
            batches: data.batches,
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

        {data.production ? (
          <ProductionCard
            variantId={variant.id}
            batchTracked={product.batchTracked}
            disabled={!stockWrite}
            {...data.production}
          />
        ) : null}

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

        <Card className="space-y-3">
          <div>
            <h2 className="font-semibold">Lagerplatz</h2>
            <p className="text-sm text-muted">
              Packliste und Wareneingang sortieren nach dem Platz – ein Weg durchs Lager.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {warehouses.map((w) => (
              <BinInput
                key={w.id}
                variantId={variant.id}
                warehouseId={w.id}
                label={multi ? `Lagerplatz in „${w.name}“` : "Lagerplatz"}
                value={data.bins.get(w.id) ?? null}
                disabled={!stockWrite}
              />
            ))}
          </div>
        </Card>

        <Card className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">Chargen und MHD</h2>
            <Link href="/lager/mhd" className="text-sm text-brand hover:underline">
              Alle ablaufenden Chargen
            </Link>
          </div>
          <BatchTrackedForm
            productId={product.id}
            tracked={product.batchTracked}
            showBestBefore={product.showBestBefore}
            expiryType={product.expiryType}
            disabled={!stockWrite}
          />
          {data.batches.length > 0 || (product.batchTracked && data.unbatched.size > 0) ? (
            <ul className="divide-y divide-border">
              {data.batches.map((b) => (
                <li key={b.id}>
                  <Link
                    href={`/lager/chargen/${b.id}`}
                    className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2 hover:underline"
                  >
                    <span className="font-mono font-medium">{b.number}</span>
                    <BestBefore value={b.bestBefore} today={today} blocked={Boolean(b.blockedAt)} />
                    {multi ? <span className="text-sm text-muted">{b.warehouseName}</span> : null}
                    <span className="ml-auto font-mono font-semibold">{b.onHand}</span>
                  </Link>
                </li>
              ))}
              {[...data.unbatched].map(([warehouseId, rest]) => (
                <li key={warehouseId} className="flex min-h-11 items-center gap-3 py-2 text-sm">
                  <span className="text-muted">
                    Ohne Charge
                    {multi ? ` · ${warehouses.find((w) => w.id === warehouseId)?.name ?? ""}` : ""}
                  </span>
                  <span className="ml-auto font-mono font-semibold">{rest}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              Noch keine Chargen. Mit Chargenpflicht fragt jeder Wareneingang nach Charge und MHD;
              Verkäufe nehmen dann immer die früheste MHD zuerst.
            </p>
          )}
        </Card>

        {data.purchase ? (
          <PurchaseCard
            variantId={variant.id}
            targetStock={variant.targetStock}
            write={purchasingWrite}
            {...data.purchase}
          />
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

function ProductionCard({
  variantId,
  batchTracked,
  disabled,
  previews,
  rows,
}: {
  variantId: string;
  batchTracked: boolean;
  disabled: boolean;
  previews: (Awaited<ReturnType<typeof productionPreview>> & { name: string })[];
  rows: Awaited<ReturnType<typeof listProductions>>;
}) {
  // Standard-Lager zuerst (listWarehouses sortiert so), dann die übrigen
  const forForm: WarehousePreview[] = previews.map((p) => ({
    warehouseId: p.warehouseId,
    name: p.name,
    possible: p.possible,
    recipe: p.recipe,
    earliestBestBefore: p.earliestBestBefore ? formatBestBefore(p.earliestBestBefore) : "",
    suggestedBatch: p.suggestedBatch,
  }));
  const multi = previews.length > 1;
  return (
    <Card className="space-y-3" data-fertigung="">
      <div>
        <h2 className="font-semibold">Fertigung</h2>
        <p className="text-sm text-muted">
          Vorproduziert: „Fertigen“ bucht die Inhalte ab (früheste MHD zuerst) und die Fertigware
          ein. Im Shop zählt nur, was gefertigt ist.
        </p>
      </div>
      <ProductionForm
        variantId={variantId}
        previews={forForm}
        batchTracked={batchTracked}
        disabled={disabled}
      />
      <div className="space-y-2 border-t border-border pt-3">
        <h3 className="text-sm font-medium">Letzte Fertigungen</h3>
        <ProductionList
          disabled={disabled}
          rows={rows.map((r) => ({
            id: r.id,
            kind: r.kind,
            quantity: r.quantity,
            remaining: r.remaining,
            meta: [
              dateFormat.format(r.createdAt),
              r.createdByName,
              multi ? r.warehouseName : null,
              r.batchNumber
                ? `Charge ${r.batchNumber}${r.bestBefore ? `, MHD ${formatBestBefore(r.bestBefore)}` : ""}`
                : null,
              r.note || null,
            ]
              .filter(Boolean)
              .join(" · "),
          }))}
        />
      </div>
    </Card>
  );
}

function PurchaseCard({
  variantId,
  targetStock,
  write,
  items,
  onOrder,
  rule,
  suppliers,
}: {
  variantId: string;
  targetStock: number | null;
  write: boolean;
  items: Awaited<ReturnType<typeof suppliersOfVariant>>;
  onOrder: number;
  /** Nachbestellen im KI Automat; undefined = ohne Recht dafür */
  rule: ReorderRuleView | null | undefined;
  suppliers: { id: string; name: string }[];
}) {
  const assigned = new Set(items.map((i) => i.supplierId));
  const candidates = suppliers.filter((s) => !assigned.has(s.id));
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Einkauf</h2>
        {onOrder > 0 ? (
          <Link href="/einkauf" className="text-sm text-brand hover:underline">
            {onOrder} bestellt
          </Link>
        ) : null}
      </div>
      {write ? (
        <TargetStockInput variantId={variantId} value={targetStock} />
      ) : targetStock !== null ? (
        <p className="text-sm">Auffüllen bis {targetStock}</p>
      ) : null}
      {rule === undefined || (!rule && !write) ? null : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border p-3">
          <p className="min-w-0 text-sm">
            <span className="font-medium">Automatisch nachbestellen: </span>
            {rule
              ? rule.active
                ? `${rule.quantity} Stück bei ${rule.supplierName}, sobald der Mindestbestand erreicht ist`
                : "Regel ist aus"
              : "noch keine Regel"}
          </p>
          <Link
            href={`/automat/nachbestellen/${variantId}`}
            className="inline-flex min-h-11 items-center text-sm text-brand hover:underline"
          >
            {rule ? "Regel ansehen" : "Regel anlegen"}
          </Link>
        </div>
      )}
      {items.length === 0 ? (
        <p className="text-sm text-muted">Noch kein Lieferant zugeordnet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <Link
                href={`/einkauf/lieferanten/${item.supplierId}`}
                className="font-medium hover:underline"
              >
                {item.supplierName}
              </Link>
              {item.preferred ? <Badge tone="brand">Hauptlieferant</Badge> : null}
              {item.supplierActive ? null : <Badge>inaktiv</Badge>}
              <span className="min-w-0 flex-1 text-sm text-muted">
                {[
                  item.supplierSku ? `Art.-Nr. ${item.supplierSku}` : "",
                  item.purchasePrice !== null ? `EK ${formatPrice(item.purchasePrice)} netto` : "",
                  item.minQuantity > 1 ? `ab ${item.minQuantity} Stück` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {write ? (
                <details className="w-full">
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm text-brand">
                    Bearbeiten
                  </summary>
                  <div className="space-y-3 pb-2">
                    <ItemForm
                      idPrefix={`item-${item.id}`}
                      supplierId={item.supplierId}
                      variantId={variantId}
                      item={{
                        supplierSku: item.supplierSku,
                        purchasePrice:
                          item.purchasePrice !== null ? formatPriceInput(item.purchasePrice) : "",
                        minQuantity: item.minQuantity,
                        shelfLifeDays: item.shelfLifeDays,
                        preferred: item.preferred,
                      }}
                    />
                    <form action={removeSupplierItemAction}>
                      <input type="hidden" name="id" value={item.id} />
                      <Button type="submit" variant="secondary">
                        Zuordnung entfernen
                      </Button>
                    </form>
                  </div>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {write && candidates.length > 0 ? (
        <details className="border-t border-border pt-3">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium text-brand">
            Lieferant zuordnen
          </summary>
          <ItemForm
            idPrefix="new-supplier"
            variantId={variantId}
            suppliers={candidates.map((s) => ({ id: s.id, name: s.name }))}
          />
        </details>
      ) : write && suppliers.length === 0 && items.length === 0 ? (
        <Link href="/einkauf/lieferanten/neu" className="text-sm text-brand hover:underline">
          Lieferanten anlegen
        </Link>
      ) : null}
    </Card>
  );
}
