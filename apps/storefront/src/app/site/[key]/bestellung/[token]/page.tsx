import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import {
  canPayRenewal,
  CARRIERS,
  downloadsForOrder,
  getInvoiceForOrder,
  getPaymentAccount,
  lockRenewalPayment,
  isOnlineProvider,
  mollieUsable,
  getOrderByToken,
  listShipments,
  trackingUrl,
  withTenant,
  type Address,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { conversionEventId } from "@wawisys/apps/chatgpt-ads";
import { DownloadList } from "@/components/download-list";
import { CommerceEvent } from "@wawisys/consent/react";
import { OpenAiOrderPixel } from "@/components/openai-order-pixel";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { formatIban } from "@/lib/payment";
import { ReorderButton } from "@/components/reorder-button";
import { PayButton } from "./pay-button";

/* Statusseite ohne Login: wer den geheimen Link hat (Bestätigungsmail), sieht die Bestellung. */

export const metadata: Metadata = {
  title: "Deine Bestellung",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Params = { params: Promise<{ key: string; token: string }> };

const STATUS = {
  new: "Eingegangen",
  paid: "Bezahlt",
  shipped: "Versendet",
  cancelled: "Storniert",
} as const;

/** Pixel nur am Tag der Bestellung – nicht, wenn jemand Tage später den Link aus der Mail öffnet */
function placedToday(createdAt: Date): boolean {
  return Date.now() - createdAt.getTime() < 24 * 60 * 60 * 1000;
}

function AddressBlock({ title, address }: { title: string; address: Address }) {
  return (
    <div className="space-y-1 text-sm">
      <h3 className="font-medium">{title}</h3>
      <p className="text-muted">
        {[
          address.name,
          address.company,
          address.street,
          address.street2,
          `${address.postalCode} ${address.city}`,
          address.country,
        ]
          .filter(Boolean)
          .map((line, i) => (
            <span key={i} className="block">
              {line}
            </span>
          ))}
      </p>
    </div>
  );
}

export default async function OrderStatusPage({ params }: Params) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  const { order, invoice, renewal, downloads, shipments } = await withTenant(
    db,
    front.shop.tenantId,
    async (tx) => {
      const order = await getOrderByToken(tx, front.shop.shopId, token);
      // Abo-Lieferung: offen und selbst bezahlbar? (Rechnungsmodus, nach abgelehnter Abbuchung)
      const state = order?.subscriptionContractId
        ? await lockRenewalPayment(tx, order.id, false)
        : null;
      const mollie = state
        ? mollieUsable(await getPaymentAccount(tx, "mollie"), front.shop.status === "live")
        : false;
      return {
        order,
        invoice: order ? await getInvoiceForOrder(tx, order.id) : null,
        // Digitale Artikel (S8): erst nach der Zahlung
        downloads: order ? await downloadsForOrder(tx, order.id) : [],
        // Teillieferungen (Versand ausbauen): alle Sendungen mit Inhalt
        shipments: order?.partiallyShippedAt ? await listShipments(tx, order.id) : [],
        renewal:
          state && (state.order.subscriptionCycle ?? 0) > 1
            ? {
                payable: mollie && canPayRenewal(state),
                charge: state.contract.paymentMode === "charge",
              }
            : null,
      };
    },
  );
  if (!order) notFound();
  const base = await shopBase();
  const company = front.company;
  // Mollie meldet „bezahlt“ meist sofort, manchmal erst Sekunden später per Webhook; bei PayPal
  // und Stripe holt der Abgleich im Hintergrund nach, was bei der Rückkehr noch offen war
  const online = order.paymentProvider === "mollie" || isOnlineProvider(order.paymentProvider);
  const awaitingOnline = online && order.status === "new" && !renewal?.payable;
  const payOnline = Boolean(renewal?.payable);
  // App „ChatGPT Ads“: Bestellung messen – nicht für Tests, Stornos und alte Links aus Mails
  const pixel = front.openaiPixel;
  // Gekauft (K3) und OpenAI: nicht für Tests, Stornos, Abo-Folgebestellungen und alte Links
  const newPurchase =
    !order.test &&
    order.status !== "cancelled" &&
    !order.subscriptionContractId &&
    placedToday(order.createdAt);
  const measure = pixel?.measureOrders && newPurchase;
  // Kauf auf Rechnung (O2): „paid“ heißt hier nur „zu versenden“
  const onInvoice = order.paymentProvider === "invoice" && !order.paidAt;
  const awaitingTransfer =
    order.paymentProvider === "prepayment" && order.status === "new" && company?.iban;

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-10">
      {newPurchase ? (
        <CommerceEvent
          event={{
            name: "purchase",
            currency: "EUR",
            transactionId: String(order.number),
            once: `order-${order.id}`,
            items: order.items
              .filter((i) => i.variantId)
              .map((i) => ({ id: i.sku, name: i.title, price: i.unitPrice, quantity: i.quantity })),
          }}
        />
      ) : null}
      {measure && pixel ? (
        <OpenAiOrderPixel
          eventId={conversionEventId(order.id)}
          amount={order.total}
          currency="EUR"
          contents={order.items.map((i) => ({ id: i.sku, name: i.title, quantity: i.quantity }))}
          category={pixel.category}
        />
      ) : null}
      <div className="space-y-2">
        {order.status === "cancelled" ? (
          <p className="flex items-center gap-2 text-sm font-medium text-danger">
            <XCircle aria-hidden className="size-5" />
            {STATUS.cancelled}
          </p>
        ) : (
          <p className="flex items-center gap-2 text-sm font-medium text-success">
            <CheckCircle2 aria-hidden className="size-5" />
            {awaitingOnline
              ? "Zahlung wird geprüft"
              : order.status === "shipped" && !order.ships
                ? "Erledigt"
                : order.status === "paid" && order.partiallyShippedAt
                  ? "Teilweise versendet"
                  : onInvoice && order.status === "paid"
                    ? "Auf Rechnung – wird vorbereitet"
                    : STATUS[order.status]}
          </p>
        )}
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          {order.status === "cancelled"
            ? "Bestellung storniert"
            : renewal
              ? `Lieferung ${order.subscriptionCycle} deines Abos`
              : "Danke für deine Bestellung!"}
        </h1>
        <p className="text-muted">
          Bestellnummer <strong className="text-text">{order.number}</strong> vom{" "}
          {order.createdAt.toLocaleDateString("de-DE", {
            dateStyle: "long",
            timeZone: "Europe/Berlin",
          })}
          .{" "}
          {order.status === "cancelled"
            ? order.refundRef
              ? "Der Betrag wird über deine Zahlart erstattet."
              : order.paidAt
                ? "Bereits gezahltes Geld überweisen wir dir zurück."
                : online
                  ? "Die Zahlung wurde nicht abgeschlossen; es wurde nichts berechnet."
                  : "Es wurde nichts berechnet."
            : awaitingOnline
              ? "Sobald die Zahlung bestätigt ist, schicken wir dir eine Mail."
              : renewal && order.status === "new"
                ? "Diese Lieferung ist noch nicht bezahlt – wir versenden, sobald das Geld da ist."
                : `Eine Bestätigung ist an ${order.email} unterwegs.`}
        </p>
      </div>

      {onInvoice && order.status === "shipped" && order.paymentDueAt ? (
        <section className="space-y-1 rounded-card border border-border p-4 text-sm">
          <h2 className="font-display text-lg font-semibold">Rechnung offen</h2>
          <p className="text-muted">
            Bitte überweise{" "}
            {formatPrice(
              Math.max(0, order.total - order.credited + order.dunningFees - order.paidAmount),
            )}{" "}
            bis{" "}
            {order.paymentDueAt.toLocaleDateString("de-DE", {
              dateStyle: "long",
              timeZone: "Europe/Berlin",
            })}
            . Die Bankverbindung steht auf der Rechnung, die mit der Versandmail kam.
          </p>
        </section>
      ) : null}
      {shipments.length > 0 ? (
        <section className="space-y-3 rounded-card border border-border p-4 text-sm">
          <h2 className="font-display text-lg font-semibold">
            {order.status === "shipped" ? "Deine Sendungen" : "Ein Teil ist schon unterwegs"}
          </h2>
          {order.status === "paid" ? (
            <p className="text-muted">
              Den Rest schicken wir dir in einer weiteren Sendung, die Rechnung kommt mit der
              letzten.
            </p>
          ) : null}
          <ul className="divide-y divide-border">
            {shipments.map((sh) => {
              const link = trackingUrl(sh.carrier, sh.trackingNumber);
              return (
                <li key={sh.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                  <p className="font-medium">
                    Sendung {sh.number} vom{" "}
                    {sh.createdAt.toLocaleDateString("de-DE", {
                      dateStyle: "long",
                      timeZone: "Europe/Berlin",
                    })}
                  </p>
                  <ul className="text-muted">
                    {sh.items.map((i) => (
                      <li key={i.orderItemId}>
                        {i.quantity} × {i.title}
                        {i.label ? ` (${i.label})` : ""}
                      </li>
                    ))}
                  </ul>
                  {sh.trackingNumber ? (
                    <p>
                      Sendungsnummer{" "}
                      {link ? (
                        <a
                          href={link}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-brand underline"
                        >
                          {sh.trackingNumber}
                        </a>
                      ) : (
                        <span className="font-mono">{sh.trackingNumber}</span>
                      )}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {order.status === "shipped" && order.ships ? (
        <section className="space-y-1 rounded-card border-2 border-brand p-4 text-sm">
          <h2 className="font-display text-lg font-semibold">Deine Bestellung ist unterwegs</h2>
          <p className="text-muted">
            Versendet am{" "}
            {order.shippedAt?.toLocaleDateString("de-DE", {
              dateStyle: "long",
              timeZone: "Europe/Berlin",
            })}
            {order.carrier && order.carrier !== "other"
              ? ` mit ${CARRIERS[order.carrier as keyof typeof CARRIERS] ?? order.carrier}`
              : ""}
            .
          </p>
          {invoice ? (
            <p>
              <a
                href={`${base}/bestellung/${token}/rechnung`}
                target="_blank"
                rel="noreferrer"
                className="text-brand underline"
              >
                Rechnung {invoice.displayNumber} (PDF)
              </a>
            </p>
          ) : null}
          {order.trackingNumber ? (
            <p>
              Sendungsnummer{" "}
              {trackingUrl(order.carrier, order.trackingNumber) ? (
                <a
                  href={trackingUrl(order.carrier, order.trackingNumber)!}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-brand underline"
                >
                  {order.trackingNumber}
                </a>
              ) : (
                <span className="font-mono">{order.trackingNumber}</span>
              )}
            </p>
          ) : null}
        </section>
      ) : null}

      {order.test ? (
        <p className="rounded-card border border-border p-4 text-sm">
          <strong>Testbestellung</strong> – der Shop ist noch nicht geöffnet. Es wird nichts
          versendet und nichts berechnet.
        </p>
      ) : null}

      {payOnline ? (
        <section aria-labelledby="pay" className="space-y-3 rounded-card border-2 border-brand p-4">
          <h2 id="pay" className="font-display text-lg font-semibold">
            {renewal!.charge ? "Abbuchung hat nicht geklappt" : `${formatPrice(order.total)} offen`}
          </h2>
          <p className="text-sm text-muted">
            {renewal!.charge
              ? "Bezahle diese Lieferung jetzt online – dein Abo bucht danach über die neue Zahlungsart ab."
              : "Bezahle bequem online oder überweise den Betrag."}
          </p>
          <PayButton
            token={token}
            label={renewal!.charge ? "Zahlungsart aktualisieren" : "Jetzt online bezahlen"}
          />
        </section>
      ) : null}

      {awaitingTransfer ? (
        <section
          aria-labelledby="transfer"
          className="space-y-3 rounded-card border-2 border-brand p-4"
        >
          <h2 id="transfer" className="font-display text-lg font-semibold">
            Bitte überweise {formatPrice(order.total)}
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">Empfänger</dt>
            <dd>{company.bankAccountHolder || company.legalName}</dd>
            <dt className="text-muted">IBAN</dt>
            <dd className="font-mono">{formatIban(company.iban!)}</dd>
            {company.bic ? (
              <>
                <dt className="text-muted">BIC</dt>
                <dd className="font-mono">{company.bic}</dd>
              </>
            ) : null}
            <dt className="text-muted">Verwendungszweck</dt>
            <dd className="font-medium">Bestellung {order.number}</dd>
          </dl>
          <p className="text-xs text-muted">Wir versenden, sobald die Zahlung eingegangen ist.</p>
        </section>
      ) : null}

      {downloads.length > 0 ? (
        <section aria-labelledby="downloads" className="space-y-3">
          <h2 id="downloads" className="font-display text-lg font-semibold">
            Deine Downloads
          </h2>
          <DownloadList base={base} downloads={downloads} />
          {order.subscriptionContractId ? (
            <p className="text-xs text-muted">
              Neue Ausgaben deines Abos findest du unter „Mein Abo“.
            </p>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="items" className="space-y-3">
        <h2 id="items" className="font-display text-lg font-semibold">
          Artikel
        </h2>
        <ul className="divide-y divide-border text-sm">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3 py-2">
              <span>
                {item.quantity} × {item.title}
                {item.label ? <span className="text-muted"> ({item.label})</span> : null}
              </span>
              <span className="tabular-nums">{formatPrice(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 border-t border-border pt-3 text-sm">
          <div className="flex justify-between">
            <dt>Zwischensumme</dt>
            <dd className="tabular-nums">{formatPrice(order.subtotal)}</dd>
          </div>
          {order.discount > 0 ? (
            <div className="flex justify-between text-success">
              <dt>Rabatt ({order.discountCode})</dt>
              <dd className="tabular-nums">{formatPrice(-order.discount)}</dd>
            </div>
          ) : null}
          {order.ships ? (
            <div className="flex justify-between">
              <dt>Versand ({order.shippingZone})</dt>
              <dd className="tabular-nums">
                {order.shippingCost > 0
                  ? formatPrice(order.shippingCost)
                  : order.discountCode && order.discount === 0
                    ? `kostenlos (${order.discountCode})`
                    : "kostenlos"}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
            <dt>Gesamt</dt>
            <dd className="tabular-nums">{formatPrice(order.total)}</dd>
          </div>
          {Object.entries(order.taxes).map(([rate, amount]) => (
            <div key={rate} className="flex justify-between text-xs text-muted">
              <dt>enthaltene MwSt. {rate} %</dt>
              <dd className="tabular-nums">{formatPrice(amount)}</dd>
            </div>
          ))}
          {order.smallBusiness ? (
            <p className="text-xs text-muted">Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>
          ) : null}
        </dl>
        {/* Erneut bestellen (C13): zu heutigen Preisen in den Warenkorb */}
        <ReorderButton token={token} />
      </section>

      <section className="grid gap-6 sm:grid-cols-2">
        <AddressBlock title="Lieferadresse" address={order.shippingAddress} />
        <AddressBlock title="Rechnungsadresse" address={order.billingAddress} />
      </section>

      {order.status !== "cancelled" && !order.test ? (
        <p className="text-sm">
          <a
            href={`${base}/vertrag-widerrufen?bestellung=${token}`}
            className="inline-flex min-h-11 items-center rounded-button border-2 border-text px-4 font-medium"
          >
            Vertrag widerrufen
          </a>
        </p>
      ) : null}

      {company?.email ? (
        <p className="text-sm text-muted">
          Fragen zur Bestellung?{" "}
          <a
            href={`mailto:${company.email}?subject=Bestellung ${order.number}`}
            className="text-brand underline"
          >
            {company.email}
          </a>
        </p>
      ) : null}
    </div>
  );
}
