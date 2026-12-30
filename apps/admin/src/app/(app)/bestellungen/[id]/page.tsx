import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  cancelDeadline,
  CHANNEL_LABELS,
  CARRIERS,
  daysOverdue,
  eq,
  dunningLabel,
  getInvoiceSettings,
  listDunningNotices,
  listInvoicePayments,
  invoiceState,
  formatRate,
  getInvoiceForOrder,
  getReminderSettings,
  reminderCount,
  getOrder,
  listReturns,
  listShipments,
  listWithdrawals,
  shippableItems,
  eansFor,
  missingInvoiceFields,
  REFUND_STATUS_LABELS,
  remaining,
  RETURN_REASON_LABELS,
  settlementFor,
  schema,
  trackingUrl,
  withTenant,
  xrechnungMissing,
  type Address,
  getShippingAccount,
  listShippingLabels,
  orderParcelWeight,
  zoneOptionFor,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import {
  describeSchedule,
  firstFixedDelivery,
  formatDeliveryDate,
} from "@wawisys/db/subscriptions";
import { Printer } from "lucide-react";
import { Alert, buttonClass, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { formatDate, OrderBadges, PAYMENT_LABELS } from "@/components/order-badges";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { carrierFromCode, EU_COUNTRIES } from "@/lib/labels";
import { SendcloudError } from "@/lib/sendcloud";
import { dhlProductOf } from "@/lib/dhl";
import { dhlOptionsFor, sendcloudFor } from "@/lib/shipping";
import { allowed, requirePermission } from "@/lib/session";
import { markPaidAction } from "../actions";
import { PackScan } from "./pack-scan";
import { CancelLabelForm, CreateLabelForm } from "./label-forms";
import { PartialShipForm, ShipmentTrackingForm } from "./shipment-forms";
import {
  CancelForm,
  CreateInvoiceForm,
  DunningForm,
  InvoicePaidForm,
  RemoveInvoicePaymentForm,
  RemindPaymentForm,
  ShipForm,
} from "./order-actions";
import { RefundReturnForm, ReturnForm } from "./return-forms";

export const metadata: Metadata = { title: "Bestellung" };

/** Wie das Geld bei einer Rücksendung zurückkommt (für die Rückfrage) */
function refundHintFor(order: {
  paymentProvider: string;
  paidAt: Date | null;
  paymentRef: string | null;
}): string {
  const label = { mollie: "Mollie", paypal: "PayPal", stripe: "Stripe" }[order.paymentProvider];
  if (label && order.paidAt && order.paymentRef) return `${label} erstattet den Betrag.`;
  return settlementFor(order) === "credited"
    ? "Der Betrag mindert die offene Rechnung."
    : "Den Betrag überweist du selbst zurück.";
}

function AddressCard({ title, address }: { title: string; address: Address }) {
  return (
    <Card className="space-y-1 p-4 text-sm">
      <h2 className="font-medium">{title}</h2>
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
          <p key={i} className="text-muted">
            {line}
          </p>
        ))}
    </Card>
  );
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requirePermission("orders:read");
  const { tenant } = context;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const [company] = await tx.select().from(schema.companyProfiles);
    const order = await getOrder(tx, id);
    const account = await getShippingAccount(tx, "sendcloud");
    const dhl = await getShippingAccount(tx, "dhl");
    const zoneOption =
      (account || dhl) && order?.shippingAddress
        ? await zoneOptionFor(tx, order.shippingAddress.country)
        : null;
    // Gewichte (Verpackung, Standard) vom Anbieter der Versandart der Zone
    const weightAccount = (dhlProductOf(zoneOption?.code) ? dhl : account) ?? dhl ?? account;
    const shippable = order?.ships ? await shippableItems(tx, id) : [];
    // Scanner beim Packen erkennt Positionen auch am Barcode
    const eans = await eansFor(
      tx,
      shippable.flatMap((i) => (i.variantId ? [i.variantId] : [])),
    );
    // Nach Teilsendungen wiegt das nächste Etikett nur den Rest (L3)
    const rest = order?.partiallyShippedAt
      ? shippable
          .filter((i) => i.open > 0)
          .map((i) => ({ orderItemId: i.orderItemId, quantity: i.open }))
      : undefined;
    return {
      order,
      invoice: await getInvoiceForOrder(tx, id),
      withdrawals: await listWithdrawals(tx, { orderId: id }),
      missing: missingInvoiceFields(company ?? null),
      account,
      dhl,
      labels: await listShippingLabels(tx, id),
      weight:
        weightAccount && order?.ships ? await orderParcelWeight(tx, id, weightAccount, rest) : 0,
      zoneOption,
      reminders: await getReminderSettings(tx),
      invoiceSettings: await getInvoiceSettings(tx),
      notices: await listDunningNotices(tx, id),
      // Teilzahlungen und Verzugszinsen (O3)
      payments: order?.paymentProvider === "invoice" ? await listInvoicePayments(tx, id) : [],
      balance: order?.paymentProvider === "invoice" ? await invoiceState(tx, id) : null,
      returns: await listReturns(tx, id),
      // Teillieferungen (Versand ausbauen)
      shipments: await listShipments(tx, id),
      shippable,
      eans,
      openAfterShip: order
        ? ((
            await tx
              .select({ value: schema.shops.deliveryNoteAfterShip })
              .from(schema.shops)
              .where(eq(schema.shops.id, order.shopId))
          )[0]?.value ?? false)
        : false,
    };
  });
  const { order, invoice, missing, withdrawals, account, dhl, labels, weight, zoneOption } = data;
  const { reminders, invoiceSettings, notices, returns, shipments, shippable } = data;
  const { payments, balance, eans } = data;
  if (!order) notFound();
  // Kauf auf Rechnung (O2): offen, solange nicht bezahlt und nicht ganz gutgeschrieben (C8)
  const openInvoice =
    order.paymentProvider === "invoice" &&
    !order.paidAt &&
    order.credited < order.total &&
    (order.status === "paid" || order.status === "shipped");
  const now = new Date();
  const today = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const mayPay = allowed(context, "orders:pay");
  const mayShip = allowed(context, "orders:ship");
  const mayCancel = allowed(context, "orders:cancel");
  // Versandetikett (P1): nur mit Sendcloud, für bezahlte bzw. versendete Bestellungen mit Versand
  const labelCountry = order.shippingAddress?.country ?? "";
  const showLabels =
    mayShip &&
    order.ships &&
    !!order.shippingAddress &&
    (order.status === "paid" || order.status === "shipped" || labels.length > 0);
  // Offenes Etikett: erstellt und noch keiner Teilsendung zugeordnet (L3)
  const activeLabel = labels.find((l) => l.status === "created" && !l.orderShipmentId);
  let labelOptions: { code: string; name: string }[] = [];
  let labelError: string | null = null;
  if (showLabels && !activeLabel && EU_COUNTRIES.has(labelCountry)) {
    // DHL direkt (auch für Testbestellungen – die laufen in der DHL-Sandbox)
    if (dhl)
      labelOptions = dhlOptionsFor(order.test ? { ...dhl, sandbox: true } : dhl, labelCountry).map(
        (o) => ({ code: o.code, name: o.name }),
      );
    if (account && !order.test) {
      try {
        labelOptions = labelOptions.concat(
          (
            await sendcloudFor(account).shippingOptions({
              fromCountry: "DE",
              toCountry: labelCountry,
              weightGrams: weight,
            })
          ).map((o) => ({ code: o.code, name: `${o.carrier} – ${o.name}` })),
        );
      } catch (error) {
        if (!(error instanceof SendcloudError)) throw error;
        labelError = error.message;
      }
    }
  }
  // Bezahlt über einen Anbieter, der beim Storno selbst erstattet
  const refunder =
    order.status !== "paid"
      ? null
      : order.paymentProvider === "mollie"
        ? "Mollie"
        : order.paymentProvider === "paypal"
          ? "PayPal"
          : order.paymentProvider === "stripe"
            ? "Stripe"
            : null;
  // Rücksendungen (C8): was je Position noch zurückkommen kann
  const left = remaining(
    order.items,
    returns.flatMap((r) => r.items),
  );
  const returnLines = order.items
    .map((item) => ({
      id: item.id,
      title: [item.title, item.label ? `(${item.label})` : ""].filter(Boolean).join(" "),
      quantity: left.get(item.id)?.quantity ?? 0,
      amount: formatPrice(item.gift ? 0 : Math.max(left.get(item.id)?.amount ?? 0, 0)),
      stocked: Boolean(item.variantId || item.selection),
    }))
    .filter((l) => l.quantity > 0);
  const shippingLeft = order.shippingCost - returns.reduce((a, r) => a + r.shippingAmount, 0);
  const tracking = trackingUrl(order.carrier, order.trackingNumber);
  // Teillieferungen (Versand ausbauen; seit L3 auch eBay und Amazon), solange mehr als ein Stück
  // offen ist
  const openLines = shippable.filter((i) => i.open > 0);
  const mayShipPartial =
    mayShip &&
    order.status === "paid" &&
    order.ships &&
    openLines.reduce((a, i) => a + i.open, 0) > 1;
  const deliveryNoteUrl = data.openAfterShip ? `/bestellungen/${order.id}/lieferschein` : null;
  const steps: [string, Date | null][] = [
    ["Eingegangen", order.createdAt],
    ["Bezahlt", order.paidAt],
    ...shipments
      .filter((sh) => !sh.final)
      .map((sh): [string, Date] => [`Teillieferung ${sh.number}`, sh.createdAt]),
    [
      order.ships ? (shipments.length > 0 ? "Vollständig versendet" : "Versendet") : "Erledigt",
      order.shippedAt,
    ],
    // Zustellung meldet Sendcloud (P1 Schritt 3), nur wenn ein Etikett zugestellt ist
    ...(labels.some((l) => l.deliveredAt)
      ? [["Zugestellt", labels.find((l) => l.deliveredAt)!.deliveredAt] as [string, Date | null]]
      : []),
    ...(order.cancelledAt ? [["Storniert", order.cancelledAt] as [string, Date]] : []),
  ];

  return (
    <>
      <PageHeader title={`Bestellung ${order.number}`}>
        <OrderBadges order={order} />
      </PageHeader>
      <p className="mb-6 text-sm text-muted">
        {formatDate(order.createdAt)} ·{" "}
        {PAYMENT_LABELS[order.paymentProvider] ?? order.paymentProvider}
        {order.paymentRef ? ` (${order.paymentRef}, ${order.paymentStatus ?? "–"})` : null}
        {order.channelOrderId
          ? ` · ${CHANNEL_LABELS[order.channel as keyof typeof CHANNEL_LABELS] ?? order.channel}-Bestellung ${order.channelOrderId}`
          : null}
        {" · "}
        <a
          href={`mailto:${order.email}?subject=Bestellung ${order.number}`}
          className="hover:underline"
        >
          {order.email}
        </a>
        {order.phone ? ` · ${order.phone}` : null}
        {order.customerId ? (
          <>
            {" · "}
            <Link href={`/kunden/${order.customerId}`} className="hover:underline">
              Kunde
            </Link>
          </>
        ) : null}
      </p>

      {withdrawals.map((w) => (
        <div
          key={w.id}
          role="status"
          className="mb-4 rounded-card border border-warning/40 bg-warning/15 p-4 text-sm"
        >
          <p className="font-medium">
            Widerruf eingegangen am {formatDate(w.receivedAt)} (über die Widerrufsfunktion)
          </p>
          <p className="text-muted">
            {w.name} · {w.email} · „{w.contract}“{w.details ? ` · ${w.details}` : ""}
          </p>
          <p className="text-muted">
            Bitte prüfen. Noch nicht versendet: stornieren. Schon versendet: sobald die Ware zurück
            ist, unten unter „Rücksendungen“ erfassen und erstatten.
          </p>
        </div>
      ))}
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card className="space-y-3 p-4 text-sm">
          <h2 className="font-medium">Ablauf</h2>
          <ol className="space-y-2">
            {steps.map(([label, at]) => (
              <li key={label} className="flex justify-between gap-3">
                <span className={at ? "" : "text-muted"}>{label}</span>
                <span className="text-muted">{at ? formatDate(at) : "–"}</span>
              </li>
            ))}
          </ol>
          {order.paymentReminders > 0 && order.status === "new" && order.paymentRemindedAt ? (
            <p className="text-muted">
              {order.paymentReminders === 1
                ? "An die Zahlung erinnert"
                : `${order.paymentReminders}× an die Zahlung erinnert`}
              , zuletzt {formatDate(order.paymentRemindedAt)}.
              {order.paymentReminders >= reminderCount(reminders) &&
              cancelDeadline(reminders, order.paymentRemindedAt)
                ? ` Ohne Zahlung wird sie am ${formatDate(cancelDeadline(reminders, order.paymentRemindedAt)!)} automatisch storniert.`
                : ""}
            </p>
          ) : null}
          {order.carrier ? (
            <p>
              {CARRIERS[order.carrier as keyof typeof CARRIERS] ?? order.carrier}
              {order.trackingNumber ? (
                tracking ? (
                  <>
                    {" · "}
                    <a
                      href={tracking}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-brand hover:underline"
                    >
                      {order.trackingNumber}
                    </a>
                  </>
                ) : (
                  <span className="font-mono"> · {order.trackingNumber}</span>
                )
              ) : null}
            </p>
          ) : null}
          {order.ships && (order.status === "paid" || order.status === "shipped") ? (
            <p>
              <a
                href={`/bestellungen/${order.id}/lieferschein`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 font-medium text-brand hover:underline"
              >
                <Printer aria-hidden className="size-4" />
                {order.status === "paid" && order.partiallyShippedAt
                  ? "Lieferschein für den Rest (PDF)"
                  : "Lieferschein (PDF)"}
              </a>
              {order.giftInfo ? (
                <span className="block text-xs text-muted">Ohne Preise, mit dem Gruß.</span>
              ) : null}
            </p>
          ) : null}
          {order.ships &&
          order.status === "paid" &&
          mayShip &&
          shippable.some((i) => i.open > 0) ? (
            <PackScan
              lines={shippable
                .filter((i) => i.open > 0)
                .map((i) => ({
                  id: i.orderItemId,
                  sku: i.sku,
                  ean: i.variantId ? (eans.get(i.variantId) ?? null) : null,
                  title: i.label ? `${i.title} – ${i.label}` : i.title,
                  open: i.open,
                }))}
            />
          ) : null}
          {invoice ? (
            <p>
              <a
                href={`/bestellungen/${order.id}/rechnung`}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-brand hover:underline"
              >
                Rechnung {invoice.displayNumber} (PDF)
              </a>
              <span className="text-muted"> · </span>
              <a
                href={`/bestellungen/${order.id}/xrechnung`}
                className="font-medium text-brand hover:underline"
              >
                XRechnung (XML)
              </a>
              {xrechnungMissing(invoice.data).length > 0 ? (
                <span className="block text-sm text-muted">
                  Für die XRechnung fehlt im Firmenprofil:{" "}
                  {xrechnungMissing(invoice.data).join(", ")} – Behörden lehnen sie sonst ab.
                </span>
              ) : null}
            </p>
          ) : order.status === "shipped" ? (
            <div className="space-y-2">
              <p className="text-muted">
                Noch keine Rechnung.
                {missing.length > 0 ? ` Im Firmenprofil fehlt: ${missing.join(", ")}.` : ""}
              </p>
              {mayShip || mayPay ? <CreateInvoiceForm id={order.id} /> : null}
            </div>
          ) : null}
          {order.refundRef ? (
            <p className="text-muted">
              Erstattet über {PAYMENT_LABELS[order.paymentProvider] ?? order.paymentProvider} (
              {order.refundRef})
            </p>
          ) : null}
        </Card>

        {(mayPay || mayShip || mayCancel) &&
        (order.status === "new" || order.status === "paid" || order.status === "shipped") ? (
          <Card className="space-y-4 p-4 lg:col-span-2">
            <h2 className="font-medium">Abwickeln</h2>
            {mayPay && order.status === "new" && order.paymentProvider === "prepayment" ? (
              <form action={markPaidAction} className="space-y-2">
                <input type="hidden" name="id" value={order.id} />
                <p className="text-sm text-muted">
                  Vorkasse: Sobald {formatPrice(order.total)} mit „Bestellung {order.number}“
                  eingegangen sind, als bezahlt markieren.
                </p>
                <ConfirmButton
                  question={`Zahlungseingang für Bestellung ${order.number} bestätigen?`}
                >
                  Zahlung eingegangen
                </ConfirmButton>
              </form>
            ) : null}
            {mayPay && order.status === "new" && order.paymentProvider === "prepayment" ? (
              <div className="space-y-2 border-t border-border pt-4">
                <p className="text-sm text-muted">
                  {reminders.enabled
                    ? `Automatisch: Erinnerung nach ${reminders.firstDays} Tagen${
                        reminders.secondDays !== null
                          ? `, letzte nach ${reminders.secondDays} Tagen`
                          : ""
                      }${
                        reminders.cancelDays !== null
                          ? `, Storno nach ${reminders.cancelDays} Tagen`
                          : ""
                      }.`
                    : "Automatische Zahlungserinnerungen sind aus (Einstellungen → Zahlung)."}
                </p>
                <RemindPaymentForm
                  id={order.id}
                  question={`Zahlungserinnerung zu Bestellung ${order.number} an ${order.email} senden?`}
                />
              </div>
            ) : null}
            {openInvoice ? (
              <div className="space-y-3">
                {order.status === "paid" ? (
                  <p className="text-sm text-muted">
                    Kauf auf Rechnung: Du kannst gleich versenden. Fällig wird die Rechnung{" "}
                    {order.paymentTermDays ?? invoiceSettings.termDays} Tage nach dem Versand.
                  </p>
                ) : (
                  <p className="text-sm">
                    Rechnung offen:{" "}
                    <strong>
                      {formatPrice(
                        balance?.open ?? order.total - order.credited + order.dunningFees,
                      )}
                    </strong>
                    {balance && (balance.fees > 0 || balance.interest > 0)
                      ? ` (davon ${[
                          balance.fees > 0 ? `${formatPrice(balance.fees)} Mahngebühren` : "",
                          balance.interest > 0
                            ? `${formatPrice(balance.interest)} Zinsen${balance.rate ? `, ${formatRate(balance.rate)} im Jahr` : ""}`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(", ")})`
                      : ""}
                    {balance && balance.paid > 0
                      ? ` · ${formatPrice(balance.paid)} schon bezahlt`
                      : ""}
                    {order.credited > 0 ? ` · ${formatPrice(order.credited)} gutgeschrieben` : ""}
                    {order.paymentDueAt ? (
                      <>
                        {" "}
                        · fällig am {formatDeliveryDate(order.paymentDueAt)}
                        {daysOverdue(order.paymentDueAt, now) > 0 ? (
                          <strong className="text-danger">
                            {" "}
                            · {daysOverdue(order.paymentDueAt, now)} Tage überfällig
                          </strong>
                        ) : null}
                      </>
                    ) : null}
                  </p>
                )}
                {mayPay ? (
                  <InvoicePaidForm
                    id={order.id}
                    today={today}
                    open={balance?.open ?? order.total - order.credited + order.dunningFees}
                    question={`Zahlungseingang für Bestellung ${order.number} buchen?`}
                  />
                ) : null}
                {mayPay && order.status === "shipped" ? (
                  <div className="space-y-2 border-t border-border pt-4">
                    <p className="text-sm text-muted">
                      {order.dunningLevel >= invoiceSettings.levels
                        ? "Alle Mahnstufen sind verschickt. Weiter geht es nur außerhalb von wawisys (Mahnbescheid, Inkasso)."
                        : invoiceSettings.autoDunning
                          ? `Automatisch: Zahlungserinnerung ${invoiceSettings.firstDays} Tage nach Fälligkeit, danach alle ${invoiceSettings.intervalDays} Tage die nächste Stufe.`
                          : "Automatische Mahnungen sind aus (Einstellungen → Zahlung)."}
                    </p>
                    {order.dunningLevel < invoiceSettings.levels ? (
                      <DunningForm
                        id={order.id}
                        label={dunningLabel(order.dunningLevel + 1, invoiceSettings.levels)}
                        question={`${dunningLabel(order.dunningLevel + 1, invoiceSettings.levels)} zu Bestellung ${order.number} an ${order.email} senden?`}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            {payments.length > 0 ? (
              <div className="space-y-1 border-t border-border pt-4 text-sm">
                <p className="font-medium">Zahlungseingänge</p>
                <ul className="divide-y divide-border">
                  {payments.map((p) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-1"
                    >
                      <span>
                        {formatDeliveryDate(p.paidAt)} · <strong>{formatPrice(p.amount)}</strong>
                      </span>
                      {mayPay && (order.status === "paid" || order.status === "shipped") ? (
                        <RemoveInvoicePaymentForm
                          id={p.id}
                          question={`Zahlung über ${formatPrice(p.amount)} vom ${formatDeliveryDate(p.paidAt)} zurücknehmen?`}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {notices.length > 0 ? (
              <ul className="space-y-1 border-t border-border pt-4 text-sm">
                {notices.map((n) => (
                  <li key={n.id}>
                    <a
                      href={`/bestellungen/${order.id}/mahnung/${n.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 font-medium text-brand hover:underline"
                    >
                      <Printer aria-hidden className="size-4" />
                      {n.label} vom {formatDate(n.createdAt)} (PDF)
                    </a>
                    <span className="text-muted">
                      {" "}
                      · {formatPrice(n.amount)}
                      {n.manual ? " · von Hand" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {order.status === "new" && order.paymentProvider !== "prepayment" ? (
              <p className="text-sm text-muted">Die Zahlung ist noch nicht bestätigt.</p>
            ) : null}
            {mayShip && order.status === "paid" && missing.length > 0 ? (
              <p className="rounded-control border border-warning/40 bg-warning/15 p-3 text-sm">
                Beim Versand entsteht die Rechnung. Im{" "}
                <Link href="/einstellungen/firma" className="font-medium underline">
                  Firmenprofil
                </Link>{" "}
                fehlt dafür noch: {missing.join(", ")}. Versenden geht trotzdem – die Rechnung lässt
                sich danach erstellen.
              </p>
            ) : null}
            {mayShip && (order.status === "paid" || order.status === "shipped") ? (
              <ShipForm
                id={order.id}
                carriers={Object.entries(CARRIERS)}
                // Mit Etikett, aber noch nicht versendet: dessen Daten vorschlagen
                carrier={
                  order.carrier ??
                  (activeLabel?.trackingNumber ? carrierFromCode(activeLabel.carrierCode) : null)
                }
                trackingNumber={order.trackingNumber ?? activeLabel?.trackingNumber ?? null}
                shipped={order.status === "shipped"}
                deliveryNoteUrl={deliveryNoteUrl}
                returnTracking={
                  order.channel === "otto"
                    ? { carrier: order.returnCarrier, trackingNumber: order.returnTrackingNumber }
                    : null
                }
              />
            ) : null}
            {mayShipPartial ? (
              <details className="border-t border-border pt-4" open={!!order.partiallyShippedAt}>
                <summary className="flex min-h-11 cursor-pointer items-center font-medium">
                  {order.partiallyShippedAt ? "Nächste Teillieferung" : "Teilweise versenden"}
                </summary>
                <div className="pt-3">
                  <PartialShipForm
                    id={order.id}
                    carriers={Object.entries(CARRIERS)}
                    lines={openLines.map((i) => ({
                      orderItemId: i.orderItemId,
                      sku: i.sku,
                      title: i.label ? `${i.title} (${i.label})` : i.title,
                      open: i.open,
                      quantity: i.quantity,
                    }))}
                    carrier={
                      activeLabel?.trackingNumber ? carrierFromCode(activeLabel.carrierCode) : null
                    }
                    trackingNumber={activeLabel?.trackingNumber ?? null}
                    // Offenes Etikett gehört dann zu dieser Sendung; sonst eins mit erstellen (L3)
                    labelId={activeLabel?.trackingNumber ? activeLabel.id : null}
                    label={
                      !activeLabel && labelOptions.length > 0
                        ? {
                            options: labelOptions,
                            defaultCode:
                              zoneOption && labelOptions.some((o) => o.code === zoneOption.code)
                                ? zoneOption.code
                                : null,
                            test: order.test,
                          }
                        : null
                    }
                    deliveryNoteUrl={deliveryNoteUrl}
                    returnTracking={
                      order.channel === "otto" ? { carrier: null, trackingNumber: null } : null
                    }
                  />
                </div>
              </details>
            ) : null}
            {mayCancel && order.status !== "shipped" && order.partiallyShippedAt ? (
              <p className="border-t border-border pt-4 text-sm text-muted">
                Stornieren geht nicht mehr – ein Teil ist schon verschickt. Verschick den Rest und
                erfasse danach eine Rücksendung für das, was zurückkommt.
              </p>
            ) : null}
            {mayCancel && order.status !== "shipped" && !order.partiallyShippedAt ? (
              <div className="border-t border-border pt-4">
                <CancelForm
                  id={order.id}
                  question={
                    refunder
                      ? `Bestellung ${order.number} stornieren? ${refunder} erstattet ${formatPrice(order.total)}, der Bestand wird zurückgebucht.`
                      : order.status === "paid" && order.paidAt
                        ? `Bestellung ${order.number} stornieren? Der Bestand wird zurückgebucht; den Betrag überweist du selbst zurück.`
                        : `Bestellung ${order.number} stornieren? Der Bestand wird zurückgebucht.`
                  }
                />
              </div>
            ) : null}
          </Card>
        ) : null}
      </div>

      {shipments.length > 0 ? (
        <Card id="sendungen" className="mb-4 space-y-4 p-4">
          <h2 className="font-medium">Sendungen</h2>
          <ul className="divide-y divide-border text-sm">
            {shipments.map((sh) => {
              const link = trackingUrl(sh.carrier, sh.trackingNumber);
              return (
                <li key={sh.id} className="space-y-2 py-3 first:pt-0">
                  <p>
                    <span className="font-medium">
                      {sh.final ? "Letzte Sendung" : `Teillieferung ${sh.number}`}
                    </span>{" "}
                    · {formatDate(sh.createdAt)}
                    {sh.carrier
                      ? ` · ${CARRIERS[sh.carrier as keyof typeof CARRIERS] ?? sh.carrier}`
                      : ""}
                    {sh.trackingNumber ? (
                      link ? (
                        <>
                          {" · "}
                          <a
                            href={link}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-brand hover:underline"
                          >
                            {sh.trackingNumber}
                          </a>
                        </>
                      ) : (
                        <span className="font-mono"> · {sh.trackingNumber}</span>
                      )
                    ) : null}
                  </p>
                  <ul className="text-muted">
                    {sh.items.map((i) => (
                      <li key={i.orderItemId}>
                        {i.quantity} × {i.title}
                        {i.label ? ` (${i.label})` : ""}
                      </li>
                    ))}
                  </ul>
                  <p>
                    <a
                      href={`/bestellungen/${order.id}/lieferschein?sendung=${sh.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 font-medium text-brand hover:underline"
                    >
                      <Printer aria-hidden className="size-4" />
                      Lieferschein {sh.final
                        ? "der letzten Sendung"
                        : `Teillieferung ${sh.number}`}{" "}
                      (PDF)
                    </a>
                    {sh.labelId ? (
                      <a
                        href={`/bestellungen/${order.id}/etikett/${sh.labelId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-4 inline-flex min-h-11 items-center gap-2 font-medium text-brand hover:underline"
                      >
                        <Printer aria-hidden className="size-4" />
                        Etikett (PDF)
                      </a>
                    ) : null}
                  </p>
                  {mayShip && !sh.final ? (
                    <details>
                      <summary className="flex min-h-11 cursor-pointer items-center text-brand">
                        Sendungsnummer ändern
                      </summary>
                      <div className="pt-2">
                        <ShipmentTrackingForm
                          id={order.id}
                          shipmentId={sh.id}
                          carriers={Object.entries(CARRIERS)}
                          carrier={sh.carrier}
                          trackingNumber={sh.trackingNumber}
                          returnTracking={
                            order.channel === "otto"
                              ? {
                                  carrier: sh.returnCarrier,
                                  trackingNumber: sh.returnTrackingNumber,
                                }
                              : null
                          }
                        />
                      </div>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {order.status === "shipped" && (returns.length > 0 || mayShip) ? (
        <Card id="ruecksendungen" className="mb-4 space-y-4 p-4">
          <h2 className="font-medium">Rücksendungen</h2>
          {returns.length > 0 ? (
            <ul className="divide-y divide-border text-sm">
              {returns.map((r) => (
                <li key={r.id} className="space-y-2 py-3 first:pt-0">
                  <p>
                    <span className="font-medium">{formatDate(r.createdAt)}</span> ·{" "}
                    {RETURN_REASON_LABELS[r.reason]} ·{" "}
                    {formatPrice(r.itemsAmount + r.shippingAmount)} ·{" "}
                    <span className="text-muted">{REFUND_STATUS_LABELS[r.refundStatus]}</span>
                  </p>
                  <ul className="text-muted">
                    {r.items.map((i) => (
                      <li key={i.id}>
                        {i.quantity}× {i.title}
                        {i.label ? ` (${i.label})` : ""} · {formatPrice(i.amount)}
                        {i.restock ? " · zurück ins Lager" : " · nicht verkaufbar"}
                      </li>
                    ))}
                    {r.shippingAmount > 0 ? (
                      <li>Versand · {formatPrice(r.shippingAmount)}</li>
                    ) : null}
                  </ul>
                  {r.note ? <p className="text-muted">{r.note}</p> : null}
                  {r.creditNoteId && r.creditNoteNumber ? (
                    <a
                      href={`/bestellungen/${order.id}/gutschrift/${r.creditNoteId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 font-medium text-brand hover:underline"
                    >
                      <Printer aria-hidden className="size-4" />
                      Gutschrift {r.creditNoteNumber} (PDF)
                    </a>
                  ) : null}
                  {r.refundStatus === "manual" ? (
                    <p className="text-muted">
                      Bitte {formatPrice(r.itemsAmount + r.shippingAmount)} selbst an den Kunden
                      überweisen.
                    </p>
                  ) : null}
                  {r.refundStatus === "open" && mayCancel ? (
                    <RefundReturnForm
                      orderId={order.id}
                      returnId={r.id}
                      question={`${formatPrice(r.itemsAmount + r.shippingAmount)} erstatten? ${refundHintFor(order)}`}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {mayShip && returnLines.length > 0 ? (
            <ReturnForm
              orderId={order.id}
              lines={returnLines}
              shippingLeft={shippingLeft > 0 ? formatPrice(shippingLeft) : null}
              reasons={Object.entries(RETURN_REASON_LABELS)}
              mayRefund={mayCancel}
              refundHint={refundHintFor(order)}
            />
          ) : mayShip ? (
            <p className="text-sm text-muted">Alle Positionen sind zurückgekommen.</p>
          ) : null}
        </Card>
      ) : null}

      {showLabels ? (
        <Card className="mb-4 space-y-3 p-4">
          <h2 className="font-medium">Versandetikett</h2>
          {labels.length > 0 ? (
            <ul className="divide-y divide-border text-sm">
              {labels.map((l) => (
                <li key={l.id} className="space-y-2 py-2 first:pt-0">
                  <p className={l.status === "cancelled" ? "text-muted line-through" : ""}>
                    {l.optionName}
                    {l.trackingNumber ? (
                      <span className="font-mono"> · {l.trackingNumber}</span>
                    ) : null}{" "}
                    · {formatDate(l.createdAt)} · {(l.weight / 1000).toLocaleString("de-DE")} kg
                    {l.orderShipmentId
                      ? ` · ${(() => {
                          const sh = shipments.find((x) => x.id === l.orderShipmentId);
                          return sh?.final ? "letzte Sendung" : `Teillieferung ${sh?.number ?? ""}`;
                        })()}`
                      : ""}
                  </p>
                  {l.statusMessage && l.status === "created" ? (
                    <p className="text-xs text-muted">
                      {l.provider === "dhl" ? "DHL" : "Sendcloud"}: {l.statusMessage}
                      {l.statusAt ? ` (${formatDate(l.statusAt)})` : ""}
                    </p>
                  ) : null}
                  {l.status === "created" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/bestellungen/${order.id}/etikett/${l.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonClass("secondary")}
                      >
                        <Printer aria-hidden className="size-4" />
                        Etikett drucken (PDF)
                      </a>
                      <CancelLabelForm orderId={order.id} labelId={l.id} />
                    </div>
                  ) : (
                    <p className="text-xs text-muted">Storniert</p>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {!account && !dhl ? (
            <p className="text-sm text-muted">
              Etiketten direkt aus der Bestellung:{" "}
              <Link href="/einstellungen/versand" className="font-medium text-brand underline">
                Sendcloud oder DHL unter Einstellungen → Versand verbinden
              </Link>
              .
            </p>
          ) : activeLabel ? null : !EU_COUNTRIES.has(labelCountry) ? (
            <p className="text-sm text-muted">
              Lieferung außerhalb der EU: Das Etikett braucht Zolldaten – bitte direkt beim
              Versanddienst erstellen und die Sendungsnummer unter „Abwickeln“ eintragen.
            </p>
          ) : labelError && labelOptions.length === 0 ? (
            <Alert tone="danger">{labelError}</Alert>
          ) : order.status === "paid" || order.status === "shipped" ? (
            <CreateLabelForm
              orderId={order.id}
              options={labelOptions}
              defaultCode={
                zoneOption && labelOptions.some((o) => o.code === zoneOption.code)
                  ? zoneOption.code
                  : null
              }
              weight={weight}
              paid={order.status === "paid"}
              test={order.test}
            />
          ) : null}
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="self-start overflow-hidden p-0 md:p-0 lg:col-span-2">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Artikel</th>
                <th className="px-4 py-2 text-right font-medium">Menge</th>
                <th className="px-4 py-2 text-right font-medium">Summe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {order.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{item.title}</p>
                    {item.subscriptionTerms ? (
                      <p className="text-xs font-medium text-brand">
                        Im Abo „{item.subscriptionTerms.name}“:{" "}
                        {describeSchedule(item.subscriptionTerms)}
                      </p>
                    ) : null}
                    {item.subscriptionTerms?.fixed && !order.subscriptionContractId ? (
                      <p className="text-xs font-medium text-warning-text">
                        Feste Termine: erste Lieferung zum{" "}
                        {formatDeliveryDate(
                          firstFixedDelivery(
                            order.paidAt ?? order.createdAt,
                            item.subscriptionTerms.fixed,
                          ),
                        )}{" "}
                        – nicht früher versenden
                      </p>
                    ) : null}
                    <p className="text-xs text-muted">
                      {[item.label, item.sku, `${formatPrice(item.unitPrice)} · ${item.taxRate} %`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{item.quantity}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatPrice(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border text-sm">
              <tr>
                <td className="px-4 pt-3" colSpan={2}>
                  Zwischensumme
                </td>
                <td className="px-4 pt-3 text-right tabular-nums">{formatPrice(order.subtotal)}</td>
              </tr>
              {order.discount > 0 ? (
                <tr>
                  <td className="px-4 pt-1" colSpan={2}>
                    Rabattcode {order.discountCode}
                  </td>
                  <td className="px-4 pt-1 text-right tabular-nums">
                    {formatPrice(-order.discount)}
                  </td>
                </tr>
              ) : null}
              <tr>
                <td className="px-4 pt-1" colSpan={2}>
                  Versand ({order.shippingZone})
                  {order.discountCode && order.discount === 0
                    ? ` – kostenlos mit Code ${order.discountCode}`
                    : ""}
                </td>
                <td className="px-4 pt-1 text-right tabular-nums">
                  {formatPrice(order.shippingCost)}
                </td>
              </tr>
              <tr className="font-semibold">
                <td className="px-4 pt-1" colSpan={2}>
                  Gesamt
                </td>
                <td className="px-4 pt-1 text-right tabular-nums">{formatPrice(order.total)}</td>
              </tr>
              {Object.entries(order.taxes).map(([rate, amount]) => (
                <tr key={rate} className="text-xs text-muted">
                  <td className="px-4 pt-1" colSpan={2}>
                    enthaltene MwSt. {rate} %
                  </td>
                  <td className="px-4 pt-1 text-right tabular-nums">{formatPrice(amount)}</td>
                </tr>
              ))}
              <tr>
                <td className="px-4 pb-3 text-xs text-muted" colSpan={3}>
                  {order.smallBusiness ? "Kleinunternehmer nach § 19 UStG" : ""}
                </td>
              </tr>
            </tfoot>
          </table>
        </Card>
        <div className="space-y-4">
          <AddressCard title="Lieferadresse" address={order.shippingAddress} />
          <AddressCard title="Rechnungsadresse" address={order.billingAddress} />
          {order.giftInfo ? (
            <Card className="space-y-1 p-4 text-sm">
              <h2 className="font-medium">Geschenk</h2>
              <p className="text-muted">
                Von {order.giftInfo.from}. Bitte keine Rechnung und keine Preise ins Paket.
              </p>
              {order.giftInfo.message ? (
                <p className="whitespace-pre-line">Gruß fürs Paket: „{order.giftInfo.message}“</p>
              ) : null}
            </Card>
          ) : null}
          {order.note ? (
            <Card className="space-y-1 p-4 text-sm">
              <h2 className="font-medium">Anmerkung</h2>
              <p className="whitespace-pre-line text-muted">{order.note}</p>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
