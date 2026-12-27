import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  AI_ADDON_AVAILABLE,
  BILLING_LABELS,
  grossCents,
  isBilling,
  isPlanId,
  listBillingInvoices,
  PLAN_LIMITS,
  tariffLabel,
  TARIFF_COUNTRIES,
  TARIFF_COUNTRY_NOTE,
  tariffBuyerProfile,
  tenantBilling,
  usage,
  withTenant,
  type Subscription,
} from "@wawisys/db";
import { OPERATOR } from "@wawisys/legal";
import { Alert, Badge, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { paypalAutopayUrl } from "@/lib/billing";
import { db } from "@/lib/db";
import { paypalConfigured } from "@/lib/paypal";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";
import { cancelSubscriptionAction } from "./actions";
import { TariffForm } from "./tariff-form";

export const metadata: Metadata = { title: "Abo-Tarif" };

type Props = { searchParams: Promise<{ plan?: string; billing?: string; hinweis?: string }> };

const DATE = new Intl.DateTimeFormat("de-DE", { dateStyle: "long" });
const EURO = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

const HINTS: Record<string, { tone: "success" | "info" | "danger"; text: string }> = {
  aktiv: { tone: "success", text: "Danke! Dein Abo ist aktiv." },
  wartet: {
    tone: "info",
    text: "PayPal bestätigt das Abo gerade. Das kann einen Moment dauern – lade die Seite gleich neu.",
  },
  abgebrochen: { tone: "info", text: "Abgebrochen – es wurde nichts abgeschlossen." },
  gekuendigt: { tone: "success", text: "Gekündigt. PayPal bucht nichts mehr ab." },
  gewechselt: {
    tone: "success",
    text: "Dein neuer Tarif gilt ab sofort. Den Rest deines bisherigen Beitrags erstattet PayPal in den nächsten Tagen.",
  },
  geplant: {
    tone: "success",
    text: "Der Wechsel ist bestätigt und gilt zum Ende deines bezahlten Zeitraums.",
  },
  "kuendigung-fehlgeschlagen": {
    tone: "danger",
    text: "PayPal hat die Kündigung nicht bestätigt. Das Abo läuft weiter – bitte noch einmal versuchen oder in deinem PayPal-Konto kündigen.",
  },
  fehler: { tone: "danger", text: "Das hat nicht geklappt. Bitte noch einmal versuchen." },
};

const STATUS: Record<
  Subscription["status"],
  { label: string; tone: "brand" | "warning" | "neutral" }
> = {
  active: { label: "Aktiv", tone: "brand" },
  suspended: { label: "Zahlung offen", tone: "warning" },
  cancelled: { label: "Gekündigt", tone: "neutral" },
  expired: { label: "Beendet", tone: "neutral" },
  pending: { label: "Wartet auf PayPal", tone: "neutral" },
};

/** Einstellungen → Abo-Tarif: aktuelles Abo, Abschluss über PayPal, Kündigen. Nur Inhaber (billing:write). */
export default async function TariffPage({ searchParams }: Props) {
  if (env.SELF_HOSTED) notFound();
  const { tenant } = await requirePermission("billing:write");
  const params = await searchParams;
  const [billing, used, invoices, profile] = await withTenant(
    db,
    tenant.tenantId,
    async (tx) =>
      [
        await tenantBilling(tx),
        await usage(tx),
        await listBillingInvoices(tx),
        await tariffBuyerProfile(tx),
      ] as const,
  );
  // Weg A (Len, 25.12.): Tarife vorerst nur für Firmen mit Sitz in Deutschland
  const abroad =
    profile !== null && !(TARIFF_COUNTRIES as readonly string[]).includes(profile.country);
  const current = billing.current;
  const upcoming = billing.upcoming;
  // Ohne Abo gelten die Grenzen von Start (ENTSCHEIDUNGEN.md, Punkt 42)
  const limits = PLAN_LIMITS[current?.plan ?? "start"];
  const refunded = billing.history.find((s) => s.endedAt && s.refundCents);
  const canChange = current && !upcoming && current.status !== "suspended";
  const hint = params.hinweis ? HINTS[params.hinweis] : undefined;

  return (
    <>
      <PageHeader title="Abo-Tarif" />
      <div className="space-y-6">
        {hint ? <Alert tone={hint.tone}>{hint.text}</Alert> : null}
        {!billing.internal && !current && billing.history[0]?.reversedAt ? (
          <Alert tone="danger">
            Die letzte Zahlung wurde bei PayPal zurückgebucht oder erstattet. Das Abo ist damit
            beendet und bei PayPal gekündigt – schließe bitte ein neues ab.
          </Alert>
        ) : null}

        {billing.internal ? (
          <Card>
            <p>
              <b>{tenant.name}</b> nutzt wawisys kostenlos – ohne Abo und ohne Grenzen.
            </p>
          </Card>
        ) : current ? (
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">
                {tariffLabel(current.plan, current.aiRuns)} · {BILLING_LABELS[current.billing]}
              </h2>
              <Badge tone={STATUS[current.status].tone}>{STATUS[current.status].label}</Badge>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted">Betrag</dt>
              <dd>
                {EURO.format(current.netCents / 100)} netto,{" "}
                {EURO.format(grossCents(current.plan, current.billing, current.aiRuns) / 100)} inkl.
                USt
              </dd>
              {current.paidUntil ? (
                <>
                  <dt className="text-muted">
                    {current.status === "cancelled" ? "Gilt bis" : "Nächste Zahlung"}
                  </dt>
                  <dd>{DATE.format(current.paidUntil)}</dd>
                </>
              ) : null}
            </dl>
            {upcoming ? (
              <Alert tone="info">
                Ab {upcoming.startsAt ? DATE.format(upcoming.startsAt) : "dem Laufzeitende"}:{" "}
                <b>
                  {tariffLabel(upcoming.plan, upcoming.aiRuns)} · {BILLING_LABELS[upcoming.billing]}
                </b>{" "}
                für {EURO.format(upcoming.netCents / 100)} netto. Bis dahin gilt dein bisheriger
                Tarif.
              </Alert>
            ) : null}
            {refunded?.refundCents ? (
              <p className="text-sm text-muted">
                Beim Wechsel erstattet: {EURO.format(refunded.refundCents / 100)} (nicht genutzter
                Rest des vorherigen Tarifs).
              </p>
            ) : null}
            {current.status === "suspended" ? (
              <Alert tone="danger">
                PayPal konnte den Betrag nicht abbuchen. Bitte prüfe deine Zahlungsquelle bei PayPal
                – nach 30 Tagen ohne Zahlung wird dein Shop geschlossen (deine Daten bleiben).
              </Alert>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <a
                href={paypalAutopayUrl()}
                className="inline-flex min-h-11 items-center text-sm font-medium text-brand-text underline underline-offset-2"
                target="_blank"
                rel="noreferrer"
              >
                In PayPal verwalten
              </a>
              {upcoming ? (
                <form action={cancelSubscriptionAction}>
                  <input type="hidden" name="subscriptionId" value={upcoming.id} />
                  <ConfirmButton
                    variant="secondary"
                    question="Geplanten Tarif kündigen? Dein Abo endet dann zum Ende des bezahlten Zeitraums."
                  >
                    Kündigen
                  </ConfirmButton>
                </form>
              ) : current.status === "active" || current.status === "suspended" ? (
                <form action={cancelSubscriptionAction}>
                  <input type="hidden" name="subscriptionId" value={current.id} />
                  <ConfirmButton
                    variant="secondary"
                    question="Abo kündigen? Es gilt bis zum Ende des bezahlten Zeitraums."
                  >
                    Kündigen
                  </ConfirmButton>
                </form>
              ) : null}
            </div>
          </Card>
        ) : null}

        {!billing.internal ? (
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">
              Nutzung{current ? "" : " (ohne Abo gelten die Grenzen von Start)"}
            </h2>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
              <UsageRow
                label="Bestellungen diesen Monat"
                used={used.ordersThisMonth}
                limit={limits.ordersPerMonth}
                note="laufen auch darüber weiter"
              />
              <UsageRow label="Artikel" used={used.products} limit={limits.products} />
              <UsageRow
                label="Nutzer (inkl. offener Einladungen)"
                used={used.users}
                limit={limits.users}
              />
              <dt>REST-API, Webhooks und Claude</dt>
              <dd className="text-right">{limits.api ? "enthalten" : "ab Tarif Shop"}</dd>
              <dt>KI Automat</dt>
              <dd className="text-right">
                {current?.aiRuns
                  ? `${current.aiRuns} Läufe im Monat`
                  : AI_ADDON_AVAILABLE
                    ? "Zusatzpaket „+ KI“ ab Tarif Shop"
                    : "Zusatzpaket „+ KI“ kommt bald"}
              </dd>
            </dl>
          </Card>
        ) : null}

        {canChange && paypalConfigured() ? (
          <Card className="space-y-4">
            <h2 className="text-lg font-semibold">Tarif wechseln</h2>
            <TariffForm
              plan={isPlanId(params.plan) ? params.plan : current.plan}
              billing={isBilling(params.billing) ? params.billing : current.billing}
              current={{
                plan: current.plan,
                billing: current.billing,
                aiRuns: current.aiRuns,
                cancelled: current.status === "cancelled",
                until: current.paidUntil ? DATE.format(current.paidUntil) : null,
              }}
            />
          </Card>
        ) : null}

        {!billing.internal && !current ? (
          <Card className="space-y-4">
            <h2 className="text-lg font-semibold">Tarif wählen</h2>
            {abroad ? (
              <Alert tone="info">{TARIFF_COUNTRY_NOTE}</Alert>
            ) : paypalConfigured() ? (
              <TariffForm
                plan={isPlanId(params.plan) ? params.plan : "shop"}
                billing={isBilling(params.billing) ? params.billing : "yearly"}
              />
            ) : (
              <p className="text-sm text-muted">
                Die Abrechnung über PayPal ist noch nicht eingerichtet. Bis dahin nutzt du wawisys
                ohne Kosten.
              </p>
            )}
          </Card>
        ) : null}

        {invoices.length > 0 ? (
          <Card className="space-y-3" id="rechnungen">
            <h2 className="text-lg font-semibold">Rechnungen</h2>
            <p className="text-sm text-muted">
              Je Zahlung bei PayPal eine Rechnung der {BILLING_ISSUER}, als PDF mit E-Rechnung
              (ZUGFeRD). Sie kommt auch per Mail an den Inhaber.
            </p>
            <ul className="divide-y divide-border">
              {invoices.map((invoice) => (
                <li
                  key={invoice.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      {invoice.kind === "credit" ? "Gutschrift" : "Rechnung"}{" "}
                      {invoice.displayNumber}
                    </p>
                    <p className="text-sm text-muted">
                      {DATE.format(invoice.issuedAt)} ·{" "}
                      {EURO.format(
                        ((invoice.kind === "credit" ? -1 : 1) * invoice.grossCents) / 100,
                      )}
                      {invoice.data.service
                        ? ` · ${periodLabel(invoice.data.service.periodStart, invoice.data.service.periodEnd)}`
                        : ""}
                    </p>
                  </div>
                  <a
                    href={`/einstellungen/tarif/rechnungen/${invoice.id}`}
                    className="inline-flex min-h-11 items-center text-sm font-medium text-brand-text underline underline-offset-2"
                    target="_blank"
                    rel="noreferrer"
                  >
                    PDF öffnen
                  </a>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}

const BILLING_ISSUER = OPERATOR.name;

const SHORT = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "UTC" });
function periodLabel(start: string, end: string): string {
  return `${SHORT.format(new Date(`${start}T00:00:00Z`))} – ${SHORT.format(new Date(`${end}T00:00:00Z`))}`;
}

function UsageRow({
  label,
  used,
  limit,
  note,
}: {
  label: string;
  used: number;
  limit: number | null;
  note?: string;
}) {
  const over = limit !== null && used > limit;
  return (
    <>
      <dt>
        {label}
        {over && note ? <span className="text-muted"> – {note}</span> : null}
      </dt>
      <dd className={over ? "text-right font-medium text-danger" : "text-right"}>
        {limit === null ? `${used} · unbegrenzt` : `${used} von ${limit}`}
      </dd>
    </>
  );
}
