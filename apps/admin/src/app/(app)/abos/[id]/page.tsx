import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  berlinDay,
  describeCoupon,
  describeDiscount,
  describeOffer,
  describeSchedule,
  formatDeliveryDate,
  getSubscriptionDetail,
  portalOptions,
  withTenant,
} from "@wawisys/db";
import { formatPrice, formatPriceInput } from "@wawisys/db/catalog";
import { Alert, Badge, Card } from "@wawisys/ui";
import { formatDate } from "@/components/order-badges";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { ACTOR_LABELS, CYCLE_STATUS, EVENT_LABELS, SUBSCRIPTION_STATUS } from "../labels";
import { NOTICES, type Notice } from "../notices";
import { AboActions } from "./abo-actions";

export const metadata: Metadata = { title: "Abo" };

const KIND = { ordinary: "ordentlich", extraordinary: "außerordentlich" } as const;

/** Grund und Angebot aus dem Kündigungsablauf im Portal (S6) */
function eventNote(details: Record<string, unknown>): string | null {
  const offer = details.offer as Parameters<typeof describeOffer>[0] | undefined;
  if (offer && typeof details.reasonLabel === "string") {
    return `Grund: ${details.reasonLabel} · Angebot: ${describeOffer(offer)}`;
  }
  if (details.offerDeclined === true) return "Angebot abgelehnt";
  if (typeof details.title === "string" && typeof details.cycle === "number") {
    return `${details.cycle}. Lieferung: ${details.title}`;
  }
  return null;
}

export default async function SubscriptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ hinweis?: string }>;
}) {
  const context = await requirePermission("subscriptions:read");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const detail = await getSubscriptionDetail(tx, id.data);
    if (!detail) return null;
    return { ...detail, options: await portalOptions(tx, detail.contract) };
  });
  if (!data) notFound();
  const { contract, lines, cycles, events, cancellations, next, nextLocked, options } = data;
  const mayWrite = allowed(context, "subscriptions:write");
  const mayCustomers = allowed(context, "customers:read");
  const status = SUBSCRIPTION_STATUS[contract.status]!;
  const a = contract.shippingAddress;
  const open = cancellations.filter((c) => !c.applied && !c.decision);
  const hint = (await searchParams).hinweis;
  const notice = hint && Object.hasOwn(NOTICES, hint) ? NOTICES[hint as Notice] : null;

  return (
    <>
      <PageHeader title={`Abo ${contract.number}`} />
      <div className="space-y-6">
        {notice ? (
          <Alert tone="success" role="status">
            {notice}
          </Alert>
        ) : null}
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={status.tone}>{status.label}</Badge>
            {open.length > 0 ? <Badge tone="danger">Kündigung prüfen</Badge> : null}
            <span className="text-sm text-muted">
              {contract.terms.name} · {describeSchedule(contract.terms)} · Rabatt{" "}
              {describeDiscount(contract.terms.discount)} ·{" "}
              {contract.paymentMode === "charge" ? "Abbuchung per Mollie" : "Rechnung (Vorkasse)"}
            </span>
          </div>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">Kunde</dt>
              <dd>
                {contract.customerId && mayCustomers ? (
                  <Link href={`/kunden/${contract.customerId}`} className="text-brand underline">
                    {contract.billingAddress.name}
                  </Link>
                ) : (
                  contract.billingAddress.name
                )}{" "}
                ·{" "}
                <a href={`mailto:${contract.email}`} className="text-brand underline">
                  {contract.email}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-muted">Abgeschlossen</dt>
              <dd>{formatDate(contract.startedAt)}</dd>
            </div>
            <div>
              <dt className="text-muted">Lieferungen bezahlt</dt>
              <dd>
                {contract.deliveries}
                {contract.retentionDiscount &&
                contract.retentionDiscount.toDelivery > contract.deliveries
                  ? ` · ${contract.retentionDiscount.percent} % Treue-Angebot für Lieferung ${contract.retentionDiscount.fromDelivery}–${contract.retentionDiscount.toDelivery}`
                  : ""}
                {contract.couponDiscount &&
                (contract.couponDiscount.toDelivery === null ||
                  contract.couponDiscount.toDelivery > contract.deliveries)
                  ? ` · ${describeCoupon(contract.couponDiscount)}`
                  : ""}
                {contract.endsAfterDelivery !== null
                  ? ` · endet nach der ${contract.endsAfterDelivery}.`
                  : contract.terms.maxDeliveries
                    ? ` von ${contract.terms.maxDeliveries}`
                    : ""}
              </dd>
            </div>
            {contract.terms.prepaid && contract.prepaidThrough !== null ? (
              <div>
                <dt className="text-muted">Prepaid</dt>
                <dd>
                  bezahlt bis Lieferung {contract.prepaidThrough}
                  {contract.prepaidRenew
                    ? ` · ${contract.terms.prepaid.deliveries} weitere gekauft, Abbuchung mit Lieferung ${contract.prepaidThrough + 1}`
                    : contract.terms.prepaid.after === "end"
                      ? " · endet danach"
                      : " · danach je Lieferung"}
                </dd>
              </div>
            ) : null}
            {contract.giftInfo ? (
              <div>
                <dt className="text-muted">Geschenk</dt>
                <dd>
                  von {contract.giftInfo.from}
                  {contract.giftInfo.recipientEmail
                    ? ` an ${contract.giftInfo.recipientEmail}`
                    : ""}
                  {contract.giftInfo.message ? ` · „${contract.giftInfo.message}“` : ""}
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-muted">Lieferadresse</dt>
              <dd>
                {[a.name, a.street, `${a.postalCode} ${a.city}`, a.country]
                  .filter(Boolean)
                  .join(", ")}
              </dd>
            </div>
          </dl>
        </Card>

        {lines.some((l) => l.pendingPrice !== null) ? (
          <Card className="space-y-1 text-sm">
            <h2 className="font-medium">Angekündigte Preise</h2>
            {lines
              .filter((l) => l.pendingPrice !== null)
              .map((l) => (
                <p key={l.id}>
                  {l.title}: {formatPrice(l.basePrice ?? 0)} → {formatPrice(l.pendingPrice!)} ab der
                  ersten Lieferung nach dem {formatDeliveryDate(l.pendingFrom!)}
                </p>
              ))}
          </Card>
        ) : null}

        {next && contract.nextAt ? (
          <Card className="space-y-2">
            <h2 className="font-medium">
              {contract.status === "paused" ? "Pausiert, weiter am" : "Nächste Lieferung"}{" "}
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
                    {l === next.gift ? <span className="text-muted"> · Geschenk</span> : null}
                    {l.stock < l.quantity ? (
                      <span className="text-danger"> · Bestand {l.stock}</span>
                    ) : null}
                  </span>
                  <span className="tabular-nums">
                    {l === next.gift ? "gratis" : formatPrice(l.unitPrice * l.quantity)}
                  </span>
                </li>
              ))}
              {next.total !== null ? (
                <li className="flex justify-between gap-3 border-t border-border pt-1 font-medium">
                  <span>Gesamt mit Versand</span>
                  <span className="tabular-nums">{formatPrice(next.total)}</span>
                </li>
              ) : null}
            </ul>
            {nextLocked ? (
              <p className="text-sm text-muted">
                Die Bestellung zu dieser Lieferung ist schon angelegt – Termin und Inhalt stehen
                fest.
              </p>
            ) : null}
          </Card>
        ) : null}

        {mayWrite ? (
          <section aria-label="Abo ändern" className="space-y-2">
            <h2 className="font-medium">Ändern</h2>
            <AboActions
              id={contract.id}
              status={contract.status}
              hasNext={Boolean(contract.nextAt)}
              locked={nextLocked}
              nextDay={contract.nextAt ? berlinDay(contract.nextAt) : null}
              today={berlinDay(new Date())}
              lines={lines.map((l) => ({
                id: l.id,
                label: l.label ? `${l.title} (${l.label})` : l.title,
                quantity: l.quantity,
                price: l.basePrice !== null ? formatPriceInput(l.basePrice) : "",
              }))}
              plans={options.plans.map((p) => ({
                id: p.id,
                label: `${p.name} – ${describeSchedule(p)}`,
                total: p.total,
              }))}
              swap={options.swap.filter((o) => o.stock > 0)}
              address={{
                name: a.name,
                company: a.company ?? "",
                street: a.street,
                street2: a.street2 ?? "",
                postalCode: a.postalCode,
                city: a.city,
                country: a.country,
              }}
              cancellations={open.map((c) => ({
                id: c.id,
                label: `${KIND[c.kind as keyof typeof KIND] ?? c.kind}${c.effectiveDate ? ` zum ${c.effectiveDate}` : ""}${c.reason ? ` – „${c.reason}“` : ""}`,
              }))}
            />
          </section>
        ) : null}

        <Card className="space-y-2">
          <h2 className="font-medium">Lieferungen und Zahlungen</h2>
          <ul className="divide-y divide-border text-sm">
            {cycles.map((c) => (
              <li
                key={c.cycle}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
              >
                <span>
                  {c.cycle}. Lieferung · {formatDeliveryDate(c.dueAt)} ·{" "}
                  <span className={c.status === "failed" ? "text-danger" : "text-muted"}>
                    {CYCLE_STATUS[c.status] ?? c.status}
                  </span>
                  {c.attempts > 0 ? (
                    <span className="text-muted">
                      {" "}
                      · {c.attempts} Fehlversuch{c.attempts === 1 ? "" : "e"}
                      {c.retryAt ? `, nächster ${formatDeliveryDate(c.retryAt)}` : ""}
                    </span>
                  ) : null}
                  {c.lastError ? (
                    <span className="block text-xs text-muted">{c.lastError}</span>
                  ) : null}
                </span>
                {c.order ? (
                  <Link
                    href={`/bestellungen/${c.order.id}`}
                    className="inline-flex min-h-11 items-center text-brand underline"
                  >
                    Bestellung {c.order.number} · {formatPrice(c.order.total)}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>

        {cancellations.length > 0 ? (
          <Card className="space-y-2">
            <h2 className="font-medium">Kündigungen</h2>
            <ul className="divide-y divide-border text-sm">
              {cancellations.map((c) => (
                <li key={c.id} className="py-2">
                  {formatDate(c.receivedAt)} · {KIND[c.kind as keyof typeof KIND] ?? c.kind}
                  {c.effectiveDate
                    ? ` zum ${c.effectiveDate}`
                    : " zum nächstmöglichen Termin"} ·{" "}
                  {c.applied
                    ? "sofort wirksam"
                    : c.decision === "accepted"
                      ? "übernommen"
                      : c.decision === "rejected"
                        ? `abgelehnt: ${c.decisionNote ?? ""}`
                        : "zu prüfen"}
                  {c.reason ? (
                    <span className="block text-xs text-muted">Grund: {c.reason}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card className="space-y-2">
          <h2 className="font-medium">Verlauf</h2>
          <ul className="divide-y divide-border text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-x-4 py-2">
                <span>
                  {EVENT_LABELS[e.type] ?? e.type}
                  {eventNote(e.details) ? (
                    <span className="block text-xs text-muted">{eventNote(e.details)}</span>
                  ) : null}
                </span>
                <span className="text-muted">
                  {formatDate(e.createdAt)} · {ACTOR_LABELS[e.actor] ?? e.actor}
                  {e.userName ? ` (${e.userName})` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
