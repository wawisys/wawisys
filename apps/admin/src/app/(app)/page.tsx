import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import {
  countLowStock,
  lastDays,
  marginReport,
  orderStats,
  schema,
  shopReadiness,
  subscriptionStats,
  subscriptionsInUse,
  tenantLimits,
  usage,
  withTenant,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { PlanNotice } from "@/components/plan-notice";
import { db } from "@/lib/db";
import { allowed, requireTenant } from "@/lib/session";
import { shopUrl } from "@/lib/urls";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const context = await requireTenant();
  const { tenant } = context;
  const mayReports = allowed(context, "reports:read");
  const mayOrders = allowed(context, "orders:read");
  const mayAbos = allowed(context, "subscriptions:read");
  // Rohertrag nur für alle, die auch Einkaufspreise sehen dürfen
  const mayMargin = mayReports && allowed(context, "purchasing:read");
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const { shop, lowStock, stats, readiness, plan, used, abos, margin } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => {
      const shop = (await tx.select().from(schema.shops))[0];
      return {
        shop,
        lowStock: await countLowStock(tx),
        // Vor der Eröffnung gibt es nur Testbestellungen – dann zählen sie mit (gekennzeichnet)
        stats: await orderStats(tx, { includeTest: shop?.status !== "live" }),
        readiness: shop?.status === "live" ? null : await shopReadiness(tx),
        plan: await tenantLimits(tx),
        used: await usage(tx),
        // Kachel „Abos“ (Sprint S5), sobald es Pläne oder Abos gibt
        abos: mayAbos && (await subscriptionsInUse(tx)) ? await subscriptionStats(tx) : null,
        margin: mayMargin
          ? await marginReport(tx, lastDays(today, 30), { includeTest: shop?.status !== "live" })
          : null,
      };
    },
  );
  // Grenzen des Tarifs (T2): Bestellungen laufen weiter, Artikel darüber gehen nicht
  const { ordersPerMonth, products } = plan.limits;
  const overOrders = ordersPerMonth !== null && used.ordersThisMonth > ordersPerMonth;
  const fullProducts = products !== null && used.products >= products;
  const url = shop ? shopUrl(shop.slug) : null;

  return (
    <>
      <PageHeader title="Dashboard" />
      {overOrders || fullProducts ? (
        <div className="mb-4">
          <PlanNotice canChange={allowed(context, "billing:write")}>
            {overOrders
              ? `Diesen Monat ${used.ordersThisMonth} Bestellungen – im Tarif Start sind ${ordersPerMonth} enthalten. Alle Bestellungen gehen weiter durch; im Tarif Shop gibt es keine Grenze.`
              : `${used.products} von ${products} Artikeln angelegt – weitere gibt es im Tarif Shop.`}
          </PlanNotice>
        </div>
      ) : null}
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {mayReports ? (
          <>
            <Card className="space-y-1">
              <p className="text-sm text-muted">Umsatz heute</p>
              <p className="text-2xl font-semibold tabular-nums">
                {formatPrice(stats.revenueToday)}
              </p>
            </Card>
            <Card className="space-y-1">
              <p className="text-sm text-muted">Umsatz 30 Tage</p>
              <p className="text-2xl font-semibold tabular-nums">
                {formatPrice(stats.revenue30Days)}
              </p>
              <p className="text-xs text-muted">
                {stats.paidOrders30Days === 1
                  ? "1 Bestellung"
                  : `${stats.paidOrders30Days} Bestellungen`}
              </p>
            </Card>
          </>
        ) : null}
        {margin ? (
          <Link href="/bestellungen/auswertung" className="block">
            <Card className="h-full space-y-1 hover:bg-surface-2">
              <p className="text-sm text-muted">Rohertrag 30 Tage</p>
              <p className="text-2xl font-semibold tabular-nums">
                {formatPrice(margin.totals.profit)}
              </p>
              <p className="text-xs text-muted">
                {margin.totals.margin === null
                  ? "noch keine Verkäufe mit Einkaufspreis"
                  : `Marge ${String(margin.totals.margin).replace(".", ",")} %`}
              </p>
            </Card>
          </Link>
        ) : null}
        {mayOrders ? (
          <>
            <Link href="/bestellungen?status=new" className="block">
              <Card className="h-full space-y-1 hover:bg-surface-2">
                <p className="text-sm text-muted">Offen</p>
                <p className="text-2xl font-semibold tabular-nums">{stats.open}</p>
                <p className="text-xs text-muted">warten auf Zahlung</p>
              </Card>
            </Link>
            <Link href="/bestellungen?status=paid" className="block">
              <Card className="h-full space-y-1 hover:bg-surface-2">
                <p className="text-sm text-muted">Zu versenden</p>
                <p className="text-2xl font-semibold tabular-nums">{stats.toShip}</p>
                <p className="text-xs text-muted">bezahlt, noch nicht raus</p>
              </Card>
            </Link>
          </>
        ) : null}
        {abos ? (
          <Link href="/abos" className="block">
            <Card className="h-full space-y-1 hover:bg-surface-2">
              <p className="text-sm text-muted">Aktive Abos</p>
              <p className="text-2xl font-semibold tabular-nums">{abos.active}</p>
              <p className="text-xs text-muted">
                {formatPrice(abos.revenue30)} Abo-Umsatz in 30 Tagen
                {abos.review > 0 ? ` · ${abos.review} Kündigung zu prüfen` : ""}
              </p>
            </Card>
          </Link>
        ) : null}
      </div>
      {shop?.status !== "live" ? (
        <p className="-mt-2 mb-4 text-xs text-muted">
          Shop noch im Entwurf: Die Zahlen enthalten Testbestellungen.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="space-y-2">
          <p className="text-sm text-muted">Dein Shop</p>
          <p className="text-lg font-semibold">{shop?.name ?? tenant.name}</p>
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-sm font-medium text-brand underline-offset-4 hover:underline"
            >
              {url.replace(/^https?:\/\//, "")}
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          ) : null}
          <p className="text-sm text-muted">
            Status: {shop?.status === "live" ? "geöffnet" : "Entwurf (Vorschau)"}
          </p>
        </Card>
        <Card className="space-y-2">
          <p className="text-sm text-muted">Nächster Schritt</p>
          {readiness ? (
            <>
              <p className="font-medium">Shop eröffnen</p>
              <p className="text-sm text-muted">
                {readiness.filter((i) => i.required && i.done).length} von{" "}
                {readiness.filter((i) => i.required).length} Pflichtpunkten erledigt
                {readiness.find((i) => i.required && !i.done)
                  ? ` – als Nächstes: ${readiness.find((i) => i.required && !i.done)!.label}.`
                  : " – bereit."}
              </p>
              {allowed(context, "shop:publish") ? (
                <Link
                  href="/einstellungen/livegang"
                  className="inline-block text-sm font-medium text-brand underline-offset-4 hover:underline"
                >
                  Zur Prüfliste
                </Link>
              ) : null}
            </>
          ) : (
            <>
              <p className="font-medium">Shop ist geöffnet</p>
              <p className="text-sm text-muted">Bestellungen erscheinen unter Bestellungen.</p>
            </>
          )}
        </Card>
      </div>
      {allowed(context, "stock:read") ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Link href="/lager?niedrig=1" className="block">
            <Card className="space-y-1 hover:bg-surface-2">
              <p className="text-sm text-muted">Niedriger Bestand</p>
              <p className="font-mono text-3xl font-semibold">{lowStock}</p>
              <p className="text-sm text-muted">
                {lowStock === 0
                  ? "Alles über dem Mindestbestand."
                  : lowStock === 1
                    ? "Variante am oder unter dem Mindestbestand."
                    : "Varianten am oder unter dem Mindestbestand."}
              </p>
            </Card>
          </Link>
        </div>
      ) : null}
    </>
  );
}
