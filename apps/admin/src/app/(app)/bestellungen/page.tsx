import type { Metadata } from "next";
import Link from "next/link";
import {
  getInvoiceSettings,
  hasArchive,
  listOrders,
  subscriptionsInUse,
  withTenant,
  type Order,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Archive, ChartColumn, ClipboardList, Printer, ReceiptText } from "lucide-react";
import { buttonClass, Card, cn } from "@wawisys/ui";
import { formatDate, OrderBadges, PAYMENT_LABELS } from "@/components/order-badges";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { OrdersTabs } from "@/components/orders-tabs";
import { allowed, requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Bestellungen" };

const FILTERS: [Order["status"] | "abo" | "teilweise" | "", string][] = [
  ["", "Alle"],
  ["new", "Neu"],
  ["paid", "Zu versenden"],
  // Teillieferungen (Versand ausbauen): ein Teil ist raus, der Rest fehlt noch
  ["teilweise", "Teilweise versendet"],
  ["shipped", "Versendet"],
  ["cancelled", "Storniert"],
  // Abo-Bestellungen: erste Lieferung und Verlängerungen (Sprint S5)
  ["abo", "Abos"],
];

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const context = await requirePermission("orders:read");
  const { tenant } = context;
  const requested = (await searchParams).status;
  const status = FILTERS.find(([value]) => value && value === requested)?.[0] || undefined;
  const { orders, abos, archive, invoice } = await withTenant(db, tenant.tenantId, async (tx) => ({
    orders: await listOrders(tx, {
      status: status === "abo" || status === "teilweise" ? undefined : status,
      subscription: status === "abo",
      partial: status === "teilweise",
      limit: 200,
    }),
    abos: allowed(context, "subscriptions:read") && (await subscriptionsInUse(tx)),
    archive: await hasArchive(tx),
    invoice: await getInvoiceSettings(tx),
  }));

  return (
    <>
      <PageHeader title="Bestellungen">
        {allowed(context, "reports:read") && allowed(context, "purchasing:read") ? (
          <Link href="/bestellungen/auswertung" className={buttonClass("secondary")}>
            <ChartColumn aria-hidden className="size-4" />
            Auswertung
          </Link>
        ) : null}
        {archive ? (
          <Link href="/bestellungen/archiv" className={buttonClass("secondary")}>
            <Archive aria-hidden className="size-4" />
            Archiv
          </Link>
        ) : null}
        {invoice.enabled ? (
          <Link href="/bestellungen/offene-posten" className={buttonClass("secondary")}>
            <ReceiptText aria-hidden className="size-4" />
            Offene Posten
          </Link>
        ) : null}
        {allowed(context, "orders:ship") ? (
          <Link href="/bestellungen/packen" className={buttonClass("secondary")}>
            <ClipboardList aria-hidden className="size-4" />
            Packen
          </Link>
        ) : null}
        {allowed(context, "orders:ship") ? (
          <Link href="/bestellungen/etiketten" className={buttonClass("secondary")}>
            <Printer aria-hidden className="size-4" />
            Etiketten erstellen
          </Link>
        ) : null}
      </PageHeader>
      {abos ? <OrdersTabs current="orders" /> : null}
      <nav aria-label="Nach Status filtern" className="-mx-4 mb-4 overflow-x-auto px-4">
        <ul className="flex gap-2">
          {FILTERS.map(([value, label]) => (
            <li key={label} className="shrink-0">
              <Link
                href={value ? `/bestellungen?status=${value}` : "/bestellungen"}
                aria-current={(status ?? "") === value ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full border px-4 text-sm",
                  (status ?? "") === value
                    ? "border-brand bg-brand-soft font-medium text-brand"
                    : "border-border bg-surface",
                )}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {orders.length === 0 ? (
        <Card className="text-center">
          <p className="text-muted">
            {status
              ? "Keine Bestellungen mit diesem Status."
              : "Noch keine Bestellungen. Sie erscheinen hier, sobald im Shop jemand bestellt – im Vorschau-Modus als Testbestellung."}
          </p>
        </Card>
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={`/bestellungen/${o.id}`} className="block">
                  <Card className="space-y-2 p-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-medium">
                        <span className="font-mono">{o.number}</span> · {o.billingAddress.name}
                      </p>
                      <span className="font-semibold tabular-nums">{formatPrice(o.total)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-sm text-muted">
                      <OrderBadges order={o} />
                      <span>{formatDate(o.createdAt)}</span>
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
          <Card className="hidden overflow-hidden p-0 md:block md:p-0">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Nr.</th>
                  <th className="px-4 py-2 font-medium">Datum</th>
                  <th className="px-4 py-2 font-medium">Kunde</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Zahlart</th>
                  <th className="px-4 py-2 text-right font-medium">Summe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-surface-2">
                    <td className="px-4 py-3 font-mono">
                      <Link href={`/bestellungen/${o.id}`} className="font-medium hover:underline">
                        {o.number}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-muted">{formatDate(o.createdAt)}</td>
                    <td className="px-4 py-3">{o.billingAddress.name}</td>
                    <td className="px-4 py-3">
                      <OrderBadges order={o} />
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {PAYMENT_LABELS[o.paymentProvider] ?? o.paymentProvider}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {formatPrice(o.total)}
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
