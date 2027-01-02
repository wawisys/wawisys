import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  getPurchaseOrder,
  itemsOfSupplier,
  listWarehouses,
  binsFor,
  eansFor,
  trackedVariants,
  PURCHASE_STATUS_LABELS,
  purchasableVariants,
  purchaseNumber,
  reorderConfig,
  withTenant,
} from "@wawisys/db";
import { formatPrice, formatPriceInput } from "@wawisys/db/catalog";
import { Alert, Badge, Button, buttonClass, Card, Field, Input, Textarea } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import {
  addPurchaseLineAction,
  purchaseStepAction,
  receivePurchaseAction,
  removePurchaseLineAction,
  savePurchaseDetailsAction,
  sendPurchaseOrderAction,
  updatePurchaseLineAction,
} from "../actions";
import { StateForm } from "../forms";
import { ReceiptScan } from "./receipt-scan";
import { orderMail, purchaseRecipient } from "@/lib/purchase-mail";
import { formatDay, selectClass, STATUS_TONES } from "../ui";

export const metadata: Metadata = { title: "Bestellung beim Lieferanten" };

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" });

export default async function PurchaseOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ geliefert?: string }>;
}) {
  const context = await requirePermission("purchasing:read");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const write = allowed(context, "purchasing:write");
  const receive = allowed(context, "stock:write");
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const detail = await getPurchaseOrder(tx, id.data);
    if (!detail) return null;
    const draft = detail.order.status === "draft";
    return {
      detail,
      template: await reorderConfig(tx),
      warehouses: await listWarehouses(tx, context.tenant.tenantId),
      bins: await binsFor(
        tx,
        detail.lines.flatMap((l) => (l.variantId ? [l.variantId] : [])),
      ),
      tracked: await trackedVariants(
        tx,
        detail.lines.flatMap((l) => (l.variantId ? [l.variantId] : [])),
      ),
      eans: await eansFor(
        tx,
        detail.lines.flatMap((l) => (l.variantId ? [l.variantId] : [])),
      ),
      supplierItems: draft && write ? await itemsOfSupplier(tx, detail.supplier.id) : [],
      variants: draft && write ? await purchasableVariants(tx) : [],
    };
  });
  if (!data) notFound();
  const delivered = z.coerce
    .number()
    .int()
    .positive()
    .safeParse((await searchParams).geliefert);
  const { detail, warehouses, supplierItems, variants, bins, tracked, eans } = data;
  const { order, supplier, lines } = detail;
  const draft = order.status === "draft";
  const open = order.status === "ordered" || order.status === "partial";
  const multi = warehouses.length > 1;
  // Lagerplatz (M1) im Ziel-Lager; der Wareneingang sortiert danach – ein Weg durchs Lager
  const target = order.warehouseId ?? warehouses.find((w) => w.isDefault)?.id;
  const binOf = (variantId: string | null) =>
    (variantId && target && bins.get(variantId)?.get(target)) || null;
  const byBin = [...lines].sort((a, b) => {
    const x = binOf(a.variantId);
    const y = binOf(b.variantId);
    if (x && y) return x.localeCompare(y, "de", { numeric: true });
    return x ? -1 : y ? 1 : 0;
  });
  const recipient = purchaseRecipient(detail);
  const fromSupplier = new Set(supplierItems.map((i) => i.variantId));
  const others = variants.filter((v) => !fromSupplier.has(v.variantId));

  return (
    <>
      <PageHeader title={purchaseNumber(order.number)}>
        <Badge tone={STATUS_TONES[order.status]}>{PURCHASE_STATUS_LABELS[order.status]}</Badge>
      </PageHeader>
      <div className="space-y-4">
        {delivered.success && order.status === "done" ? (
          <Alert tone="success">
            {delivered.data} Stück eingebucht – die Bestellung ist vollständig geliefert.
          </Alert>
        ) : null}
        {order.sendError && order.status === "draft" ? (
          <Alert tone="danger">
            Der KI Automat konnte die Bestellung nicht verschicken: {order.sendError}
          </Alert>
        ) : null}
        <Card className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <p className="text-muted">Lieferant</p>
            <Link
              href={`/einkauf/lieferanten/${supplier.id}`}
              className="font-medium hover:underline"
            >
              {supplier.name}
            </Link>
            <p className="text-muted">
              {[supplier.contactName, supplier.email, supplier.phone].filter(Boolean).join(" · ")}
            </p>
            {supplier.customerNumber ? (
              <p className="text-muted">Kundennummer {supplier.customerNumber}</p>
            ) : null}
          </div>
          <div className="space-y-1">
            <p>
              <span className="text-muted">Angelegt </span>
              {dateFormat.format(order.createdAt)}
            </p>
            {order.orderedAt ? (
              <p>
                <span className="text-muted">Bestellt </span>
                {dateFormat.format(order.orderedAt)}
              </p>
            ) : null}
            {order.origin === "reorder" ? <p>Vom KI Automat angelegt (Nachbestellen)</p> : null}
            {order.sentAt ? (
              <p>
                <span className="text-muted">Gesendet </span>
                {dateFormat.format(order.sentAt)} an {order.sentTo}
              </p>
            ) : null}
            <p>
              <span className="text-muted">Erwartet </span>
              {formatDay(order.expectedAt)}
            </p>
            {multi ? (
              <p>
                <span className="text-muted">Ziel-Lager </span>
                {detail.warehouseName ?? "Standardlager"}
              </p>
            ) : null}
            {detail.totalNet > 0 ? (
              <p>
                <span className="text-muted">Summe </span>
                <span className="font-mono font-semibold">{formatPrice(detail.totalNet)}</span>{" "}
                netto
              </p>
            ) : null}
          </div>
          {order.note ? <p className="whitespace-pre-line sm:col-span-2">{order.note}</p> : null}
        </Card>

        {open && receive ? (
          <Card className="space-y-3">
            <h2 className="font-semibold">Wareneingang</h2>
            <p className="text-sm text-muted">
              Trage ein, was angekommen ist – vorbelegt ist die offene Menge. Gebucht wird als
              „Wareneingang“ ins Lager; mehr als bestellt geht auch.
            </p>
            <ReceiptScan
              lines={byBin
                .filter((l) => l.variantId)
                .map((l) => ({
                  id: l.id,
                  sku: l.sku,
                  ean: eans.get(l.variantId!) ?? null,
                  title: l.title,
                  rest: Math.max(l.quantity - l.received, 0),
                }))}
            />
            <StateForm action={receivePurchaseAction} className="space-y-3">
              <input type="hidden" name="orderId" value={order.id} />
              <ul className="divide-y divide-border">
                {byBin.map((l) => {
                  const rest = Math.max(l.quantity - l.received, 0);
                  const bin = binOf(l.variantId);
                  return (
                    <li key={l.id} className="flex flex-wrap items-center gap-3 py-2">
                      <label htmlFor={`recv-${l.id}`} className="min-w-0 flex-1">
                        <span className="block font-medium">{l.title}</span>
                        <span className="block text-sm text-muted">
                          {bin ? <span className="font-mono">Platz {bin} · </span> : null}
                          <span className="font-mono">{l.sku}</span> · bestellt {l.quantity} ·
                          erhalten {l.received}
                        </span>
                      </label>
                      <Input
                        id={`recv-${l.id}`}
                        name={`recv-${l.id}`}
                        inputMode="numeric"
                        defaultValue={rest}
                        disabled={!l.variantId}
                        className="w-24 text-right font-mono"
                      />
                      {l.variantId && tracked.has(l.variantId) ? (
                        // Chargenpflicht (M2): Charge und MHD je Position
                        <div className="grid w-full gap-2 sm:grid-cols-2">
                          <Input
                            name={`batch-${l.id}`}
                            aria-label={`Charge für ${l.sku}`}
                            placeholder="Charge, z. B. L2412"
                            maxLength={40}
                            autoComplete="off"
                          />
                          <Input
                            name={`mhd-${l.id}`}
                            aria-label={`MHD für ${l.sku}`}
                            placeholder="MHD, z. B. 31.12.2027"
                            inputMode="numeric"
                            autoComplete="off"
                          />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {multi ? (
                <Field label="Ins Lager" htmlFor="warehouseId" className="sm:w-72">
                  <select
                    id="warehouseId"
                    name="warehouseId"
                    defaultValue={
                      order.warehouseId ?? warehouses.find((w) => w.isDefault)?.id ?? ""
                    }
                    className={selectClass}
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
              <Button type="submit">Wareneingang buchen</Button>
            </StateForm>
          </Card>
        ) : null}

        <Card className="space-y-3">
          <h2 className="font-semibold">Positionen ({lines.length})</h2>
          {lines.length === 0 ? (
            <p className="text-sm text-muted">Noch keine Positionen.</p>
          ) : (
            <ul className="divide-y divide-border">
              {lines.map((l) => (
                <li key={l.id} className="space-y-2 py-2">
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    {l.variantId ? (
                      <Link href={`/lager/${l.variantId}`} className="font-medium hover:underline">
                        {l.title}
                      </Link>
                    ) : (
                      <span className="font-medium">{l.title}</span>
                    )}
                    <span className="text-sm text-muted">
                      <span className="font-mono">{l.sku}</span>
                      {l.supplierSku ? ` · dort ${l.supplierSku}` : ""}
                      {l.onHand !== null ? ` · Bestand ${l.onHand}` : ""}
                    </span>
                  </div>
                  {draft && write ? (
                    <div className="flex flex-wrap items-end gap-2">
                      <StateForm
                        action={updatePurchaseLineAction}
                        className="flex flex-wrap items-end gap-2"
                      >
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="lineId" value={l.id} />
                        <Field label="Menge" htmlFor={`qty-${l.id}`}>
                          <Input
                            id={`qty-${l.id}`}
                            name="quantity"
                            inputMode="numeric"
                            defaultValue={l.quantity}
                            className="w-24 text-right font-mono"
                          />
                        </Field>
                        <Field label="EK netto (€)" htmlFor={`price-${l.id}`}>
                          <Input
                            id={`price-${l.id}`}
                            name="price"
                            inputMode="decimal"
                            defaultValue={l.price !== null ? formatPriceInput(l.price) : ""}
                            className="w-28 text-right font-mono"
                          />
                        </Field>
                        <Button type="submit" variant="primary">
                          Speichern
                        </Button>
                      </StateForm>
                      <form action={removePurchaseLineAction}>
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="lineId" value={l.id} />
                        <Button type="submit" variant="ghost">
                          Entfernen
                        </Button>
                      </form>
                    </div>
                  ) : (
                    <p className="text-sm">
                      <span className="font-mono">{l.quantity}</span> bestellt
                      {draft ? null : (
                        <>
                          {" · "}
                          <span className="font-mono">{l.received}</span> erhalten
                          {l.received < l.quantity ? (
                            <>
                              {" · "}
                              <span className="font-mono">{l.quantity - l.received}</span> offen
                            </>
                          ) : null}
                        </>
                      )}
                      {l.price !== null
                        ? ` · ${formatPrice(l.price)} je Stück, ${formatPrice(l.price * l.quantity)}`
                        : ""}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}

          {draft && write ? (
            <StateForm
              action={addPurchaseLineAction}
              className="flex flex-wrap items-end gap-2 border-t border-border pt-3"
            >
              <input type="hidden" name="orderId" value={order.id} />
              <Field label="Artikel" htmlFor="add-variant" className="min-w-0 flex-1 basis-64">
                <select id="add-variant" name="variantId" className={selectClass} required>
                  <option value="">Bitte wählen</option>
                  {supplierItems.length > 0 ? (
                    <optgroup label={`Von ${supplier.name}`}>
                      {supplierItems.map((i) => (
                        <option key={i.variantId} value={i.variantId}>
                          {i.title} · {i.sku}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  <optgroup label={supplierItems.length > 0 ? "Weitere Artikel" : "Artikel"}>
                    {others.map((v) => (
                      <option key={v.variantId} value={v.variantId}>
                        {v.title} · {v.sku}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </Field>
              <Field label="Menge" htmlFor="add-quantity">
                <Input
                  id="add-quantity"
                  name="quantity"
                  inputMode="numeric"
                  defaultValue={1}
                  className="w-24 text-right font-mono"
                />
              </Field>
              <Button type="submit">Hinzufügen</Button>
            </StateForm>
          ) : null}
        </Card>

        {write && (draft || open) ? (
          <Card>
            <StateForm action={savePurchaseDetailsAction} className="space-y-3">
              <input type="hidden" name="orderId" value={order.id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Erwartet am"
                  htmlFor="expectedAt"
                  hint={
                    draft && supplier.leadTimeDays !== null
                      ? `Leer = beim Bestellen in ${supplier.leadTimeDays} Tagen`
                      : undefined
                  }
                >
                  <Input
                    id="expectedAt"
                    name="expectedAt"
                    type="date"
                    defaultValue={order.expectedAt ?? ""}
                  />
                </Field>
                {multi ? (
                  <Field label="Ziel-Lager" htmlFor="detailWarehouse">
                    <select
                      id="detailWarehouse"
                      name="warehouseId"
                      defaultValue={order.warehouseId ?? ""}
                      className={selectClass}
                    >
                      <option value="">Standardlager</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : (
                  <input type="hidden" name="warehouseId" value={order.warehouseId ?? ""} />
                )}
              </div>
              <Field label="Notiz" htmlFor="note" hint="Steht auch in der Bestell-Mail und im PDF.">
                <Textarea id="note" name="note" rows={2} defaultValue={order.note} />
              </Field>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="showPrices"
                  defaultChecked={order.showPrices}
                  className="size-5 accent-brand"
                />
                Einkaufspreise im PDF zeigen
              </label>
              <Button type="submit" variant="primary">
                Speichern
              </Button>
            </StateForm>
          </Card>
        ) : null}

        {write && (draft || open) && lines.length > 0 ? (
          <Card className="space-y-3">
            <h2 className="font-semibold">An den Lieferanten</h2>
            {recipient ? (
              <>
                <p className="text-sm text-muted">
                  wawisys schickt die Bestellung als PDF an {recipient}. Antworten gehen an deine
                  Firmenadresse, die auch eine Kopie bekommt.
                  {draft ? " Danach steht die Bestellung auf „bestellt“." : ""}
                </p>
                <StateForm
                  action={sendPurchaseOrderAction}
                  confirm={`Bestellung an ${recipient} senden?`}
                >
                  <input type="hidden" name="orderId" value={order.id} />
                  <Button type="submit">
                    {order.sentAt ? "Erneut an Lieferanten senden" : "An Lieferanten senden"}
                  </Button>
                </StateForm>
              </>
            ) : (
              <Alert tone="info">
                Beim Lieferanten fehlt die E-Mail-Adresse.{" "}
                <Link href={`/einkauf/lieferanten/${supplier.id}`} className="underline">
                  Adresse ergänzen
                </Link>
                , dann kann wawisys die Bestellung schicken.
              </Alert>
            )}
          </Card>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {lines.length > 0 ? (
            <a
              href={`/einkauf/${order.id}/pdf`}
              target="_blank"
              rel="noopener"
              className={buttonClass("primary")}
            >
              PDF öffnen
            </a>
          ) : null}
          {(draft || open) && recipient && lines.length > 0 ? (
            <a
              href={orderMail(detail, context.tenant.name, data.template)}
              className={buttonClass("primary")}
            >
              Aus eigenem Postfach bestellen
            </a>
          ) : null}
          {write && draft ? (
            <>
              <StateForm action={purchaseStepAction}>
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="step" value="ordered" />
                <Button type="submit" disabled={lines.length === 0}>
                  Als bestellt markieren
                </Button>
              </StateForm>
              <StateForm action={purchaseStepAction} confirm="Entwurf löschen?">
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="step" value="delete" />
                <Button type="submit" variant="secondary">
                  Entwurf löschen
                </Button>
              </StateForm>
            </>
          ) : null}
          {write && open ? (
            <StateForm
              action={purchaseStepAction}
              confirm={
                order.status === "ordered"
                  ? "Bestellung stornieren? Es ist noch nichts geliefert."
                  : "Den Rest nicht mehr erwarten und die Bestellung abschließen?"
              }
            >
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="step" value="close" />
              <Button type="submit" variant="secondary">
                {order.status === "ordered" ? "Bestellung stornieren" : "Rest nicht mehr erwarten"}
              </Button>
            </StateForm>
          ) : null}
        </div>
      </div>
    </>
  );
}
