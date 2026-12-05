import type { Metadata } from "next";
import Link from "next/link";
import {
  and,
  eq,
  formatDeliveryDate,
  schema,
  SUBSCRIPTION_BULK_JOB,
  listSellingPlans,
  listSubscriptions,
  SUBSCRIPTION_STATUSES,
  subscriptionStats,
  withTenant,
  type SubscriptionFilter,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Alert, Badge, Card, cn, Input } from "@wawisys/ui";
import { OrdersTabs } from "@/components/orders-tabs";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { SUBSCRIPTION_STATUS } from "./labels";
import { SelectAll } from "./select-all";

export const metadata: Metadata = { title: "Abos" };

const DUE: [string, string, number][] = [
  ["heute", "Heute fällig", 0],
  ["7", "7 Tage", 7],
  ["30", "30 Tage", 30],
];

type Params = {
  q?: string;
  status?: string;
  plan?: string;
  termin?: string;
  pruefen?: string;
  /** Job der gerade gestarteten Massenaktion */
  massen?: string;
};

function href(current: Params, change: Partial<Params>) {
  const next = { ...current, ...change };
  const query = new URLSearchParams(
    Object.entries(next).filter((e): e is [string, string] => Boolean(e[1])),
  ).toString();
  return query ? `/abos?${query}` : "/abos";
}

function Chip({ to, active, children }: { to: string; active: boolean; children: string }) {
  return (
    <Link
      href={to}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm",
        active ? "border-brand bg-brand-soft font-medium text-brand" : "border-border bg-surface",
      )}
    >
      {children}
    </Link>
  );
}

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const context = await requirePermission("subscriptions:read");
  const params = await searchParams;
  const status = SUBSCRIPTION_STATUSES.find((s) => s === params.status);
  const due = DUE.find(([key]) => key === params.termin);
  const filter: SubscriptionFilter = {
    q: params.q?.slice(0, 100),
    status,
    planId: params.plan && /^[0-9a-f-]{36}$/.test(params.plan) ? params.plan : undefined,
    dueWithinDays: due?.[2],
    review: params.pruefen === "1",
  };
  const { rows, stats, plans, bulk } = await withTenant(
    db,
    context.tenant.tenantId,
    async (tx) => ({
      rows: await listSubscriptions(tx, filter),
      stats: await subscriptionStats(tx),
      plans: await listSellingPlans(tx),
      bulk:
        params.massen && /^[0-9a-f-]{36}$/.test(params.massen)
          ? ((
              await tx
                .select()
                .from(schema.jobs)
                .where(
                  and(
                    eq(schema.jobs.id, params.massen),
                    eq(schema.jobs.type, SUBSCRIPTION_BULK_JOB),
                  ),
                )
            )[0] ?? null)
          : null,
    }),
  );
  const orders = allowed(context, "orders:read");
  const mayWrite = allowed(context, "subscriptions:write");
  const mayExport = allowed(context, "customers:export");
  const mayCustomers = allowed(context, "customers:read");
  const bulkResult = bulk?.result as { done?: number; failed?: { error: string }[] } | null;
  const exportQuery = new URLSearchParams(
    Object.entries({ q: params.q, status, plan: filter.planId, pruefen: params.pruefen }).filter(
      (e): e is [string, string] => Boolean(e[1]),
    ),
  ).toString();

  return (
    <>
      <PageHeader title="Abos" />
      {orders ? <OrdersTabs current="subscriptions" /> : null}
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="space-y-1">
          <p className="text-sm text-muted">Laufende Abos</p>
          <p className="text-2xl font-semibold tabular-nums">{stats.active}</p>
        </Card>
        <Card className="space-y-1">
          <p className="text-sm text-muted">Pausiert</p>
          <p className="text-2xl font-semibold tabular-nums">{stats.paused}</p>
        </Card>
        <Card className="space-y-1">
          <p className="text-sm text-muted">Abo-Umsatz 30 Tage</p>
          <p className="text-2xl font-semibold tabular-nums">{formatPrice(stats.revenue30)}</p>
        </Card>
        <Link href="/abos?pruefen=1" className="block">
          <Card className="h-full space-y-1 hover:bg-surface-2">
            <p className="text-sm text-muted">Kündigungen prüfen</p>
            <p
              className={cn(
                "text-2xl font-semibold tabular-nums",
                stats.review > 0 && "text-danger",
              )}
            >
              {stats.review}
            </p>
          </Card>
        </Link>
      </div>

      {bulk ? (
        <Alert tone={bulk.status === "failed" ? "danger" : "success"} className="mb-4">
          {bulk.status === "done"
            ? `Massenaktion erledigt: ${bulkResult?.done ?? 0} geändert${
                bulkResult?.failed?.length
                  ? `, ${bulkResult.failed.length} nicht (${[...new Set(bulkResult.failed.map((f) => f.error))].join("; ")})`
                  : ""
              }.`
            : bulk.status === "failed"
              ? `Massenaktion abgebrochen: ${bulk.error ?? "unbekannter Fehler"}`
              : "Massenaktion läuft im Hintergrund – Seite in ein paar Sekunden neu laden."}
        </Alert>
      ) : null}
      <form action="/abos" className="mb-3 flex gap-2">
        <label className="sr-only" htmlFor="abo-q">
          Suchen
        </label>
        <Input
          id="abo-q"
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Nummer, E-Mail, Name oder Artikel"
          className="flex-1"
        />
        {status ? <input type="hidden" name="status" value={status} /> : null}
        <button
          type="submit"
          className="min-h-11 rounded-button border border-border bg-surface px-4 text-sm font-medium"
        >
          Suchen
        </button>
      </form>
      <nav aria-label="Abos filtern" className="-mx-4 mb-4 space-y-2 overflow-x-auto px-4">
        <ul className="flex gap-2">
          <li>
            <Chip
              to={href(params, { status: undefined, pruefen: undefined })}
              active={!status && !filter.review}
            >
              Alle
            </Chip>
          </li>
          {SUBSCRIPTION_STATUSES.map((s) => (
            <li key={s}>
              <Chip to={href(params, { status: s, pruefen: undefined })} active={status === s}>
                {SUBSCRIPTION_STATUS[s]!.label}
              </Chip>
            </li>
          ))}
          <li>
            <Chip
              to={href(params, { pruefen: "1", status: undefined })}
              active={Boolean(filter.review)}
            >
              Kündigung prüfen
            </Chip>
          </li>
        </ul>
        <ul className="flex gap-2">
          {DUE.map(([key, label]) => (
            <li key={key}>
              <Chip
                to={href(params, { termin: params.termin === key ? undefined : key })}
                active={params.termin === key}
              >
                {label}
              </Chip>
            </li>
          ))}
          {plans.map((p) => (
            <li key={p.id}>
              <Chip
                to={href(params, { plan: params.plan === p.id ? undefined : p.id })}
                active={params.plan === p.id}
              >
                {p.name}
              </Chip>
            </li>
          ))}
        </ul>
      </nav>

      <nav aria-label="Werkzeuge" className="-mx-4 mb-4 overflow-x-auto px-4">
        <ul className="flex gap-2">
          <li>
            <Link
              href="/abos/auswertung"
              className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-button border border-border bg-surface px-4 text-sm font-medium"
            >
              Auswertung
            </Link>
          </li>
          <li>
            <Link
              href="/abos/kalender"
              className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-button border border-border bg-surface px-4 text-sm font-medium"
            >
              Zahlungskalender
            </Link>
          </li>
          <li>
            <Link
              href="/abos/prognose"
              className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-button border border-border bg-surface px-4 text-sm font-medium"
            >
              Bestandsprognose
            </Link>
          </li>
          {mayWrite ? (
            <li>
              <Link
                href="/abos/umzug"
                className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-button border border-border bg-surface px-4 text-sm font-medium"
              >
                Abos umziehen
              </Link>
            </li>
          ) : null}
          {mayWrite ? (
            <li>
              <Link
                href="/abos/neu"
                className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-button bg-brand px-4 text-sm font-medium text-brand-contrast"
              >
                Abo anlegen
              </Link>
            </li>
          ) : null}
        </ul>
      </nav>
      {mayWrite || mayExport ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {mayWrite && rows.length > 0 ? (
            <>
              <form id="auswahl" action="/abos/massen" />
              <SelectAll form="auswahl" />
              <button
                type="submit"
                form="auswahl"
                className="min-h-11 rounded-button border border-border bg-surface px-4 text-sm font-medium"
              >
                Massenaktion …
              </button>
            </>
          ) : null}
          {mayExport ? (
            <a
              href={`/abos/export${exportQuery ? `?${exportQuery}` : ""}`}
              className="ml-auto inline-flex min-h-11 items-center rounded-button border border-border bg-surface px-4 text-sm font-medium"
            >
              Als CSV
            </a>
          ) : null}
        </div>
      ) : null}
      {rows.length === 0 ? (
        <Card className="text-center">
          <p className="text-muted">
            Keine Abos
            {params.q || status || due || filter.review ? " zu dieser Auswahl" : " bisher"}.
          </p>
        </Card>
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {rows.map((r) => (
              <li key={r.id} className="flex items-stretch gap-2">
                {mayWrite ? (
                  <label className="flex w-11 shrink-0 items-center justify-center">
                    <span className="sr-only">Abo {r.number} auswählen</span>
                    <input
                      type="checkbox"
                      name="ids"
                      value={r.id}
                      form="auswahl"
                      className="size-5 accent-brand"
                    />
                  </label>
                ) : null}
                <Link href={`/abos/${r.id}`} className="block min-w-0 flex-1">
                  <Card className="space-y-2 p-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-medium">
                        <span className="font-mono">Abo {r.number}</span> · {r.name}
                      </p>
                      <Badge tone={SUBSCRIPTION_STATUS[r.status]!.tone}>
                        {SUBSCRIPTION_STATUS[r.status]!.label}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted">
                      {r.items} · {r.planName}
                    </p>
                    <p className="flex justify-between gap-3 text-sm">
                      <span>
                        {r.nextAt
                          ? `Nächste: ${formatDeliveryDate(r.nextAt)}`
                          : "Keine weitere Lieferung"}
                      </span>
                      {r.openCancellation ? <Badge tone="danger">Kündigung prüfen</Badge> : null}
                    </p>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
          <Card className="hidden overflow-x-auto p-0 md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-muted">
                <tr>
                  {mayWrite ? (
                    <th className="w-10 px-4 py-3">
                      <span className="sr-only">Auswahl</span>
                    </th>
                  ) : null}
                  <th className="px-4 py-3 font-medium">Abo</th>
                  <th className="px-4 py-3 font-medium">Kunde</th>
                  <th className="px-4 py-3 font-medium">Inhalt</th>
                  <th className="px-4 py-3 font-medium">Nächste Lieferung</th>
                  <th className="px-4 py-3 font-medium">Lieferungen</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-2">
                    {mayWrite ? (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          name="ids"
                          value={r.id}
                          form="auswahl"
                          aria-label={`Abo ${r.number} auswählen`}
                          className="size-5 accent-brand"
                        />
                      </td>
                    ) : null}
                    <td className="px-4 py-3">
                      <Link
                        href={`/abos/${r.id}`}
                        className="font-mono font-medium hover:underline"
                      >
                        {r.number}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      {r.customerId && mayCustomers ? (
                        <Link href={`/kunden/${r.customerId}`} className="block hover:underline">
                          {r.name}
                        </Link>
                      ) : (
                        <span className="block">{r.name}</span>
                      )}
                      <span className="block text-xs text-muted">{r.email}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="block">{r.items}</span>
                      <span className="block text-xs text-muted">
                        {r.planName} · {r.paymentMode === "charge" ? "Abbuchung" : "Rechnung"}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {r.nextAt ? formatDeliveryDate(r.nextAt) : "–"}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{r.deliveries}</td>
                    <td className="px-4 py-3">
                      <span className="flex flex-wrap gap-1">
                        <Badge tone={SUBSCRIPTION_STATUS[r.status]!.tone}>
                          {SUBSCRIPTION_STATUS[r.status]!.label}
                        </Badge>
                        {r.openCancellation ? <Badge tone="danger">Kündigung prüfen</Badge> : null}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </>
  );
}
