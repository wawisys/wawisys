import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  batchRecall,
  berlinToday,
  getBatch,
  listBatchRecalls,
  offersForBatch,
  recallAudience,
  schema,
  variantLabel,
  withTenant,
  eq,
} from "@wawisys/db";
import { formatBestBefore, recallDraft } from "@wawisys/db/batches";
import { formatPrice } from "@wawisys/db/catalog";
import { offerPrice, offerReason } from "@wawisys/db/offers";
import { Alert, Badge, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { formatDate } from "@/components/order-badges";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { endOfferAction, setBatchBlockedAction, writeOffBatchAction } from "../../actions";
import { OfferForm } from "./offer-form";
import { BestBefore } from "../../batch-badge";
import { BestBeforeForm, RecallForm } from "../../batch-forms";

/*
 * Charge (Phase M2): Bestand, MHD und Rückverfolgung – wer hat Ware aus dieser Charge bekommen?
 * Seit M3 mit Sperre und Rückruf-Mail an die Käufer.
 */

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
  // Rückruf senden: Kunden anschreiben und Charge sperren (Inhaber, Verwaltung)
  const mayRecall =
    orders && allowed(context, "customers:write") && allowed(context, "stock:write");
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const batch = await getBatch(tx, id.data);
    if (!batch) return null;
    return {
      batch,
      recall: orders ? await batchRecall(tx, batch.id) : [],
      audience: mayRecall ? await recallAudience(tx, batch.id) : null,
      recalls: orders ? await listBatchRecalls(tx, batch.id) : [],
      shopName: (await tx.select({ name: schema.shops.name }).from(schema.shops))[0]?.name ?? "",
      offers: await offersForBatch(tx, batch.id),
      product: (
        await tx
          .select({
            listPrice: schema.variants.priceGross,
            expiryType: schema.products.expiryType,
            sellable: schema.warehouses.sellable,
          })
          .from(schema.variants)
          .innerJoin(schema.products, eq(schema.products.id, schema.variants.productId))
          .innerJoin(schema.warehouses, eq(schema.warehouses.id, batch.warehouseId))
          .where(eq(schema.variants.id, batch.variantId))
      )[0],
    };
  });
  if (!data) notFound();
  const { batch, recall, audience, recalls, shopName, offers, product } = data;
  const mayOffer = allowed(context, "products:write");
  const running = offers.find((o) => o.active) ?? null;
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
            {batch.blockedAt ? (
              <p className="mt-1">
                <Badge tone="danger">Gesperrt seit {formatDate(batch.blockedAt)}</Badge>
              </p>
            ) : null}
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
            <form action={setBatchBlockedAction}>
              <input type="hidden" name="batchId" value={batch.id} />
              <input type="hidden" name="blocked" value={batch.blockedAt ? "0" : "1"} />
              <ConfirmButton
                variant="secondary"
                question={
                  batch.blockedAt
                    ? `Charge ${batch.number} wieder freigeben? Der Shop verkauft sie dann wieder.`
                    : `Charge ${batch.number} sperren? Der Shop verkauft sie dann nicht mehr.`
                }
              >
                {batch.blockedAt ? "Sperre aufheben" : "Charge sperren"}
              </ConfirmButton>
            </form>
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

        {mayOffer && product ? (
          <Card className="space-y-3">
            <div>
              <h2 className="font-semibold">Angebot für diese Charge</h2>
              <p className="text-sm text-muted">
                Die ganze Charge geht ins Angebot: Der Shop zeigt sie neben der normalen Ware mit
                Rabatt und dem Grund (kurzes MHD). Der Rabatt steigt, je näher das MHD rückt; am
                letzten Verkaufstag endet das Angebot von selbst.
              </p>
            </div>
            {running ? (
              <>
                <Alert tone="success">
                  Läuft bis {formatBestBefore(running.endsOn)} · heute{" "}
                  {formatPrice(offerPrice(product.listPrice, running.percent))} statt{" "}
                  {formatPrice(product.listPrice)} –{" "}
                  {offerReason(running.percent, running.bestBefore)}. Noch {running.stock} Stück.
                </Alert>
                <ul className="text-sm text-muted">
                  {running.steps.map((step) => (
                    <li key={`${step.percent}-${step.daysLeft}`}>
                      {step.percent} %{" "}
                      {step.daysLeft === null
                        ? "ab Start"
                        : `ab ${step.daysLeft} Tagen vor dem MHD`}
                    </li>
                  ))}
                </ul>
                <form action={endOfferAction}>
                  <input type="hidden" name="offerId" value={running.id} />
                  <ConfirmButton
                    variant="secondary"
                    question={`Angebot beenden? Die Charge ${batch.number} zählt dann wieder zum normalen Preis.`}
                  >
                    Angebot beenden
                  </ConfirmButton>
                </form>
              </>
            ) : product.expiryType === "use_by" ? (
              <p className="text-sm">Ware mit Verbrauchsdatum kommt nicht ins MHD-Angebot.</p>
            ) : !batch.bestBefore || batch.blockedAt || batch.onHand <= 0 || !product.sellable ? (
              <p className="text-sm">
                Ein Angebot geht nur für eine freie Charge mit MHD und Bestand in einem Lager für
                den Shop.
              </p>
            ) : (
              <OfferForm
                batchId={batch.id}
                bestBefore={batch.bestBefore}
                listPrice={product.listPrice}
              />
            )}
            {offers.some((o) => !o.active) ? (
              <p className="text-sm text-muted">
                Frühere Angebote:{" "}
                {offers
                  .filter((o) => !o.active)
                  .map(
                    (o) =>
                      `${formatDate(o.createdAt)} (${
                        o.endReason === "manual"
                          ? "beendet"
                          : o.endReason === "sold_out"
                            ? "ausverkauft"
                            : o.endReason === "expired"
                              ? "abgelaufen"
                              : "nicht mehr verfügbar"
                      })`,
                  )
                  .join(", ")}
              </p>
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

        {audience ? (
          <Card className="space-y-3">
            <div>
              <h2 className="font-semibold">Rückruf an die Käufer</h2>
              <p className="text-sm text-muted">
                {audience.mail.length > 0
                  ? `${audience.mail.length} ${audience.mail.length === 1 ? "Adresse bekommt" : "Adressen bekommen"} die Mail – jede einmal, Testbestellungen nicht. Danach ist die Charge gesperrt, und eine Kopie geht an dich.`
                  : "Aus dieser Charge hat noch niemand im Shop gekauft – es geht keine Mail raus."}
              </p>
            </div>
            {audience.marketplace.length > 0 ? (
              <Alert tone="info">
                {audience.marketplace.length}{" "}
                {audience.marketplace.length === 1 ? "Bestellung kam" : "Bestellungen kamen"} über
                einen Marktplatz. Schreib diese Käufer bitte über eBay bzw. Amazon an:{" "}
                {audience.marketplace
                  .map((r) => `${r.number} (${r.channel === "ebay" ? "eBay" : "Amazon"})`)
                  .join(", ")}
                .
              </Alert>
            ) : null}
            {recalls.length > 0 ? (
              <Alert tone="info">
                Schon gesendet: {recalls.map((r) => formatDate(r.createdAt)).join(", ")}. Ein
                weiterer Rückruf geht erneut an alle Käufer.
              </Alert>
            ) : null}
            <RecallForm
              batchId={batch.id}
              recipients={audience.mail.length}
              {...recallDraft({
                shopName,
                productTitle: batch.productTitle,
                variantLabel: label,
                batchNumber: batch.number,
                bestBefore: batch.bestBefore,
              })}
            />
          </Card>
        ) : null}

        {recalls.length > 0 ? (
          <Card className="space-y-3">
            <h2 className="font-semibold">Gesendete Rückrufe</h2>
            <ul className="divide-y divide-border text-sm">
              {recalls.map((r) => (
                <li key={r.id} className="py-2">
                  <p className="font-medium">{r.subject}</p>
                  <p className="text-muted">
                    {formatDate(r.createdAt)} · an {r.recipients}{" "}
                    {r.recipients === 1 ? "Adresse" : "Adressen"}
                    {r.marketplace > 0 ? ` · ${r.marketplace} über Marktplatz` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
