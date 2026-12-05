import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  describeCoupon,
  berlinDay,
  cancelChoices,
  describeSchedule,
  formatDeliveryDate,
  getPaymentAccount,
  getSubscriptionSettings,
  listPortalContracts,
  mollieUsable,
  portalBoxes,
  portalOptions,
  PREPAID_LOCKED_ACTIONS,
  prepaidLocked,
  renewalQuote,
  withTenant,
  type IntervalUnit,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { portalSession } from "@/lib/portal";
import { DELIVERY, STATUS } from "../labels";
import { PortalActions } from "./portal-actions";

/* Ein Abo im Kundenportal (Sprint S4): nächste Lieferung, Aktionen, Lieferungen, Adresse. */

export const metadata: Metadata = {
  title: "Mein Abo",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const DAY = 24 * 60 * 60 * 1000;

/** Grenzen der Datumsfelder (Berliner Tage): frühestens morgen, höchstens laut Einstellungen */
function dateLimits(nextAt: Date | null, maxRescheduleDays: number, maxPauseDays: number) {
  const now = Date.now();
  return {
    tomorrow: berlinDay(new Date(now + DAY)),
    lastReschedule: nextAt ? berlinDay(new Date(nextAt.getTime() + maxRescheduleDays * DAY)) : null,
    lastPause: berlinDay(new Date(now + maxPauseDays * DAY)),
  };
}

/** „Alle 8 Wochen“ statt „Alle 8 Wochen – alle 8 Wochen“ */
function planLabel(p: { name: string; intervalUnit: IntervalUnit; intervalCount: number }) {
  const interval = describeSchedule(p);
  return p.name.toLowerCase() === interval.toLowerCase() ? p.name : `${p.name} – ${interval}`;
}

const PAYMENT_HINT: Record<string, string> = {
  ok: "Erledigt – deine neue Zahlungsart ist hinterlegt. Den Kleinstbetrag erstatten wir dir.",
  abgebrochen: "Die Zahlung wurde abgebrochen – deine bisherige Zahlungsart gilt weiter.",
  offen: "Die Bestätigung von Mollie steht noch aus. Schau in ein paar Minuten noch einmal nach.",
};

export default async function PortalContractPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string; nummer: string }>;
  searchParams: Promise<{ zahlungsart?: string }>;
}) {
  const { key, nummer } = await params;
  const front = await getFront(key);
  if (!front) notFound();
  const base = await shopBase();
  const session = await portalSession(front);
  if (!session) redirect(`${base}/abo`);
  const data = await withTenant(db, front.shop.tenantId, async (tx) => {
    const contracts = await listPortalContracts(tx, session.email);
    // Fremde oder unbekannte Nummer: nicht gefunden – keine Auskunft über andere Abos
    const found = contracts.find((c) => String(c.contract.number) === nummer);
    if (!found) return null;
    return {
      found,
      settings: await getSubscriptionSettings(tx),
      options: await portalOptions(tx, found.contract),
      boxes: await portalBoxes(tx, found.contract),
      choices: await cancelChoices(tx, found.contract, found.nextLocked),
      // Prepaid (S7): was ein weiterer Block kostet – nur, solange er sich kaufen lässt
      prepaidQuote:
        found.contract.terms.prepaid &&
        found.contract.prepaidThrough !== null &&
        !found.contract.prepaidRenew &&
        ["active", "paused"].includes(found.contract.status) &&
        found.contract.nextAt
          ? await renewalQuote(
              tx,
              {
                ...found.contract,
                prepaidThrough: Math.max(found.contract.prepaidThrough, found.contract.deliveries),
                prepaidRenew: true,
              },
              Math.max(found.contract.prepaidThrough, found.contract.deliveries) + 1,
            )
          : null,
      mollie: mollieUsable(await getPaymentAccount(tx, "mollie"), front.shop.status === "live"),
    };
  });
  if (!data) notFound();
  const { found, settings, options, mollie, choices, prepaidQuote, boxes } = data;
  const paymentHint = PAYMENT_HINT[(await searchParams).zahlungsart ?? ""];
  const { contract, lines, next, nextLocked, deliveries } = found;
  const limits = dateLimits(contract.nextAt, settings.maxRescheduleDays, settings.maxPauseDays);
  const running = ["active", "cancelled"].includes(contract.status) && contract.nextAt;
  const a = contract.shippingAddress;
  const prepaid = contract.terms.prepaid;
  const covered = Boolean(prepaid) && next?.prepaid === "covered";

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-10">
      <div className="space-y-1">
        <Link href={`${base}/abo`} className="inline-flex min-h-11 items-center text-sm text-muted">
          ← Meine Abos
        </Link>
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          {contract.terms.name}
        </h1>
        <p className="text-muted">
          Abo {contract.number} · {STATUS[contract.status]} · {describeSchedule(contract.terms)}
        </p>
      </div>

      {next && contract.nextAt ? (
        <section
          aria-labelledby="next"
          className="space-y-3 rounded-card border-2 border-brand p-4"
        >
          <h2 id="next" className="font-display text-lg font-semibold">
            {contract.status === "paused" ? "Pausiert bis" : "Nächste Lieferung"}{" "}
            {formatDeliveryDate(contract.nextAt)}
          </h2>
          <ul className="space-y-1 text-sm">
            {[...next.lines, ...next.extras, ...(next.gift ? [next.gift] : [])].map((l) => (
              <li key={l.lineId} className="flex justify-between gap-3">
                <span>
                  {l.quantity} × {l.title}
                  {l.label ? <span className="text-muted"> ({l.label})</span> : null}
                  {l.oneTimeId ? <span className="text-muted"> · einmalig</span> : null}
                  {l === next.gift ? <span className="text-muted"> · Geschenk</span> : null}
                </span>
                <span className="tabular-nums">
                  {l === next.gift
                    ? "gratis"
                    : covered
                      ? "bezahlt"
                      : formatPrice(l.unitPrice * l.quantity)}
                </span>
              </li>
            ))}
            {next.shipping !== null && !covered ? (
              <li className="flex justify-between gap-3 text-muted">
                <span>Versand</span>
                <span className="tabular-nums">
                  {next.shipping === 0 ? "kostenlos" : formatPrice(next.shipping)}
                </span>
              </li>
            ) : null}
            {next.total !== null ? (
              <li className="flex justify-between gap-3 border-t border-border pt-1 font-semibold">
                <span>Gesamt</span>
                <span className="tabular-nums">
                  {covered ? "schon bezahlt" : formatPrice(next.total)}
                </span>
              </li>
            ) : null}
          </ul>
          {contract.couponDiscount &&
          (contract.couponDiscount.toDelivery === null ||
            next.delivery <= contract.couponDiscount.toDelivery) ? (
            <p className="text-sm text-muted">
              Enthalten: {describeCoupon(contract.couponDiscount)}.
            </p>
          ) : null}
          {nextLocked ? (
            <p className="text-sm text-muted">
              Diese Lieferung ist schon bestellt. Änderungen am Termin gelten ab der nächsten.
            </p>
          ) : null}
        </section>
      ) : null}

      {prepaid && contract.prepaidThrough !== null ? (
        <section
          aria-labelledby="prepaid"
          className="space-y-1 rounded-card bg-surface-2 p-4 text-sm"
        >
          <h2 id="prepaid" className="font-medium">
            Vorab bezahlt
          </h2>
          <p>
            {contract.deliveries >= contract.prepaidThrough && !contract.prepaidRenew
              ? `Deine ${prepaid.deliveries} bezahlten Lieferungen sind da. ${
                  prepaid.after === "end"
                    ? "Das Abo ist damit zu Ende."
                    : "Seitdem zahlst du je Lieferung."
                }`
              : `${contract.prepaidThrough - contract.deliveries} von ${prepaid.deliveries} bezahlten Lieferungen kommen noch.`}
            {contract.prepaidRenew
              ? ` Du hast ${prepaid.deliveries} weitere gekauft; sie folgen direkt danach.`
              : prepaid.after === "end" && contract.deliveries < contract.prepaidThrough
                ? " Danach endet das Abo von selbst – außer, du kaufst weitere Lieferungen."
                : ""}
          </p>
          {contract.giftInfo ? (
            <p className="text-muted">
              Geschenk an {contract.shippingAddress.name}
              {contract.giftInfo.message ? ` · „${contract.giftInfo.message}“` : ""}
            </p>
          ) : null}
        </section>
      ) : null}

      {paymentHint ? (
        <p role="status" className="rounded-card border border-border p-3 text-sm">
          {paymentHint}
        </p>
      ) : null}

      <PortalActions
        number={contract.number}
        lines={lines.map((l) => ({
          id: l.id,
          label: l.label ? `${l.title} (${l.label})` : l.title,
          quantity: l.quantity,
        }))}
        plans={options.plans.map((p) => ({
          id: p.id,
          label: planLabel(p),
          total: p.total,
        }))}
        // Tauschen nur gegen Lieferbares – sonst fiele die nächste Lieferung aus
        swap={options.swap.filter((o) => o.stock > 0)}
        oneTime={options.oneTime.filter((o) => o.stock > 0)}
        pending={options.pending}
        canUpdatePayment={mollie && ["active", "cancelled", "paused"].includes(contract.status)}
        charge={contract.paymentMode === "charge"}
        // Prepaid (S7): bezahlter Inhalt bleibt fest
        allowed={
          prepaidLocked(contract)
            ? settings.customerActions.filter((a) => !PREPAID_LOCKED_ACTIONS.has(a))
            : settings.customerActions
        }
        prepaidOffer={
          prepaid && prepaidQuote
            ? { deliveries: prepaid.deliveries, total: prepaidQuote.total }
            : null
        }
        prepaidCovered={covered}
        boxes={boxes.map((b) => ({
          lineId: b.lineId,
          count: b.count,
          selection: b.selection,
          options: b.options.map((o) => ({
            variantId: o.variantId,
            title: o.title,
            stock: o.stock,
          })),
        }))}
        running={Boolean(running)}
        active={contract.status === "active"}
        canChangeAddress={["active", "cancelled", "paused"].includes(contract.status)}
        canCancel={["active", "paused"].includes(contract.status)}
        reasons={choices.map((c) => ({
          id: c.id,
          label: c.label,
          offer: c.offer && {
            title: c.offer.title,
            text: c.offer.text,
            plans: c.offer.plans.map((p) => ({
              id: p.id,
              label: planLabel(p),
              total: p.total,
            })),
          },
        }))}
        locked={nextLocked}
        nextAt={contract.nextAt?.toISOString() ?? null}
        {...limits}
        address={{
          name: a.name,
          company: a.company ?? "",
          street: a.street,
          street2: a.street2 ?? "",
          postalCode: a.postalCode,
          city: a.city,
          country: a.country,
        }}
      />

      <section aria-labelledby="address" className="space-y-1 text-sm">
        <h2 id="address" className="font-medium">
          Lieferadresse
        </h2>
        <p className="text-muted">
          {[a.name, a.company, a.street, a.street2, `${a.postalCode} ${a.city}`, a.country]
            .filter(Boolean)
            .join(", ")}
        </p>
      </section>

      <section aria-labelledby="deliveries" className="space-y-2">
        <h2 id="deliveries" className="font-display text-lg font-semibold">
          Lieferungen
        </h2>
        <ul className="divide-y divide-border text-sm">
          {lines.length > 0 && deliveries.length === 0 ? (
            <li className="py-2">Noch keine.</li>
          ) : null}
          {deliveries.map((d) => (
            <li key={d.cycle} className="flex items-center justify-between gap-3 py-2">
              <span>
                {d.cycle}. Lieferung · {formatDeliveryDate(d.dueAt)}
                <span className="text-muted"> · {DELIVERY[d.status] ?? d.status}</span>
              </span>
              {d.order ? (
                <Link
                  href={`${base}/bestellung/${d.order.statusToken}`}
                  className="inline-flex min-h-11 items-center text-brand underline"
                >
                  Bestellung {d.order.number}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">Rechnungen findest du auf der jeweiligen Bestellung.</p>
      </section>
    </div>
  );
}
