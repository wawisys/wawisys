import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  getSupplier,
  itemsOfSupplier,
  listPurchaseOrders,
  PURCHASE_STATUS_LABELS,
  purchasableVariants,
  purchaseNumber,
  withTenant,
} from "@wawisys/db";
import { formatPrice, formatPriceInput } from "@wawisys/db/catalog";
import { Badge, Button, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import {
  createPurchaseOrderAction,
  deleteSupplierAction,
  removeSupplierItemAction,
} from "../../actions";
import { ItemForm, StateForm, SupplierForm } from "../../forms";
import { formatDay, STATUS_TONES } from "../../ui";

export const metadata: Metadata = { title: "Lieferant" };

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePermission("purchasing:read");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const write = allowed(context, "purchasing:write");
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const supplier = await getSupplier(tx, id.data);
    if (!supplier) return null;
    const items = await itemsOfSupplier(tx, supplier.id);
    const assigned = new Set(items.map((i) => i.variantId));
    return {
      supplier,
      items,
      orders: await listPurchaseOrders(tx, { supplierId: supplier.id }),
      candidates: write
        ? (await purchasableVariants(tx)).filter((v) => !assigned.has(v.variantId))
        : [],
    };
  });
  if (!data) notFound();
  const { supplier, items, orders, candidates } = data;

  return (
    <>
      <PageHeader title={supplier.name}>
        {supplier.active ? null : <Badge>inaktiv</Badge>}
      </PageHeader>
      <div className="space-y-4">
        {write ? (
          <Card>
            <SupplierForm
              supplier={{
                id: supplier.id,
                name: supplier.name,
                contactName: supplier.contactName,
                email: supplier.email,
                phone: supplier.phone,
                customerNumber: supplier.customerNumber,
                street: supplier.street,
                postalCode: supplier.postalCode,
                city: supplier.city,
                country: supplier.country,
                leadTimeDays: supplier.leadTimeDays,
                notes: supplier.notes,
                active: supplier.active,
              }}
            />
          </Card>
        ) : (
          <Card className="space-y-1 text-sm">
            {supplier.contactName ? <p>{supplier.contactName}</p> : null}
            {supplier.email ? <p>{supplier.email}</p> : null}
            {supplier.phone ? <p>{supplier.phone}</p> : null}
            {supplier.customerNumber ? <p>Kundennummer {supplier.customerNumber}</p> : null}
            {supplier.leadTimeDays !== null ? <p>Lieferzeit {supplier.leadTimeDays} Tage</p> : null}
            {supplier.notes ? (
              <p className="whitespace-pre-line text-muted">{supplier.notes}</p>
            ) : null}
          </Card>
        )}

        {write && allowed(context, "automations:approve") ? (
          <Card className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p>
              <span className="font-medium">Mail beim automatischen Nachbestellen: </span>
              {supplier.orderMailSubject || supplier.orderMailBody
                ? "eigene Vorlage"
                : "Vorlage der Firma"}
            </p>
            <Link
              href={`/automat/nachbestellen/vorlage?lieferant=${supplier.id}`}
              className="inline-flex min-h-11 items-center text-brand hover:underline"
            >
              Vorlage anpassen
            </Link>
          </Card>
        ) : null}

        <Card className="space-y-3">
          <h2 className="font-semibold">Artikel ({items.length})</h2>
          {items.length === 0 ? (
            <p className="text-sm text-muted">
              Noch keine Artikel zugeordnet. Mit Artikelnummer und Einkaufspreis des Lieferanten
              landen sie im Bestellvorschlag und in den Bestellungen.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li key={item.id} className="py-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link href={`/lager/${item.variantId}`} className="font-medium hover:underline">
                      {item.title}
                    </Link>
                    {item.preferred ? <Badge tone="brand">Hauptlieferant</Badge> : null}
                    <span className="w-full text-sm text-muted">
                      <span className="font-mono">{item.sku}</span>
                      {item.supplierSku ? ` · dort ${item.supplierSku}` : ""}
                      {item.purchasePrice !== null
                        ? ` · EK ${formatPrice(item.purchasePrice)} netto`
                        : ""}
                      {item.minQuantity > 1 ? ` · ab ${item.minQuantity} Stück` : ""}
                      {item.shelfLifeDays !== null ? ` · haltbar ${item.shelfLifeDays} Tage` : ""}
                      {` · Bestand ${item.onHand}`}
                    </span>
                  </div>
                  {write ? (
                    <details className="mt-1">
                      <summary className="flex min-h-11 cursor-pointer items-center text-sm text-brand">
                        Bearbeiten
                      </summary>
                      <div className="space-y-3 pb-2">
                        <ItemForm
                          idPrefix={`item-${item.id}`}
                          supplierId={supplier.id}
                          variantId={item.variantId}
                          item={{
                            supplierSku: item.supplierSku,
                            purchasePrice:
                              item.purchasePrice !== null
                                ? formatPriceInput(item.purchasePrice)
                                : "",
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
                Artikel zuordnen
              </summary>
              <ItemForm idPrefix="new-item" supplierId={supplier.id} variants={candidates} />
            </details>
          ) : null}
        </Card>

        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">Bestellungen</h2>
            {write && supplier.active ? (
              <StateForm action={createPurchaseOrderAction}>
                <input type="hidden" name="supplierId" value={supplier.id} />
                <Button type="submit" variant="primary">
                  Neue Bestellung
                </Button>
              </StateForm>
            ) : null}
          </div>
          {orders.length === 0 ? (
            <p className="text-sm text-muted">Noch keine Bestellungen bei diesem Lieferanten.</p>
          ) : (
            <ul className="divide-y divide-border">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/einkauf/${o.id}`}
                    className="flex min-h-11 flex-wrap items-center gap-3 py-2 hover:underline"
                  >
                    <span className="font-mono font-semibold">{purchaseNumber(o.number)}</span>
                    <Badge tone={STATUS_TONES[o.status]}>{PURCHASE_STATUS_LABELS[o.status]}</Badge>
                    <span className="text-sm text-muted">
                      {o.orderedAt
                        ? `bestellt ${formatDay(o.orderedAt.toISOString().slice(0, 10))}`
                        : "Entwurf"}
                      {o.totalNet > 0 ? ` · ${formatPrice(o.totalNet)} netto` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {write ? (
          <StateForm
            action={deleteSupplierAction}
            confirm={`Lieferant „${supplier.name}“ löschen?`}
          >
            <input type="hidden" name="id" value={supplier.id} />
            <Button type="submit" variant="secondary">
              Lieferant löschen
            </Button>
          </StateForm>
        ) : null}
      </div>
    </>
  );
}
