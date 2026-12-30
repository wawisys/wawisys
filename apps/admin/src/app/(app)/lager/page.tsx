import type { Metadata } from "next";
import Link from "next/link";
import { ScanBarcode, Search } from "lucide-react";
import { z } from "zod";
import {
  countExpiringBatches,
  listStockOverview,
  listWarehouses,
  variantLabel,
  withTenant,
} from "@wawisys/db";
import { Badge, buttonClass, Card, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { StockButton } from "@/components/stock-sheet";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { stocksFor } from "@/lib/warehouses";

export const metadata: Metadata = { title: "Lager" };

type Search = { q?: string; niedrig?: string; lager?: string };

function StockBadge({ low, onHand }: { low: boolean; onHand: number }) {
  if (onHand === 0) return <Badge tone="danger">leer</Badge>;
  if (low) return <Badge tone="warning">niedrig</Badge>;
  return null;
}

export default async function StockPage({ searchParams }: { searchParams: Promise<Search> }) {
  const context = await requirePermission("stock:read");
  const { tenant } = context;
  const params = await searchParams;
  const lowOnly = params.niedrig === "1";
  const warehouseId = z.uuid().safeParse(params.lager).data;
  const { rows, warehouses, expiring } = await withTenant(db, tenant.tenantId, async (tx) => ({
    rows: await listStockOverview(tx, { q: params.q, lowOnly, warehouseId }),
    warehouses: await listWarehouses(tx, tenant.tenantId),
    expiring: await countExpiringBatches(tx),
  }));
  const multi = warehouses.length > 1;
  const selected = warehouses.find((w) => w.id === warehouseId);
  // Lagerplatz (M1): im gewählten Lager, sonst im Standard-Lager
  const binWarehouse = selected?.id ?? warehouses.find((w) => w.isDefault)?.id;
  const binOf = (bins: Record<string, string>) => (binWarehouse ? bins[binWarehouse] : undefined);
  /** „Hauptlager 3 · Außenlager 2“ – nur mit mehreren Lagern */
  const breakdown = (byWarehouse: Record<string, number>) =>
    multi
      ? warehouses
          .filter((w) => byWarehouse[w.id])
          .map((w) => `${w.name} ${byWarehouse[w.id]}${w.sellable ? "" : " (nicht im Shop)"}`)
          .join(" · ")
      : "";

  return (
    <>
      <SectionTabs section="artikel" current="lager" />
      <PageHeader title="Lager">
        {allowed(context, "stock:write") ? (
          <>
            <Link href="/lager/eingang" className={buttonClass("secondary")}>
              <ScanBarcode aria-hidden className="size-4" />
              Wareneingang scannen
            </Link>
            <Link href="/lager/inventur" className={buttonClass("secondary")}>
              Inventur
            </Link>
          </>
        ) : null}
        <Link href="/lager/mhd" className={buttonClass("secondary")}>
          MHD
          {expiring > 0 ? <Badge tone="warning">{expiring}</Badge> : null}
        </Link>
        {allowed(context, "settings:write") ? (
          <Link href="/einstellungen/lager" className={buttonClass("secondary")}>
            Lager verwalten
          </Link>
        ) : null}
      </PageHeader>

      <form
        className={`mb-4 grid gap-2 ${multi ? "sm:grid-cols-[1fr_auto_auto_auto]" : "sm:grid-cols-[1fr_auto_auto]"}`}
        role="search"
      >
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          />
          <Input
            name="q"
            type="search"
            defaultValue={params.q}
            placeholder="Titel, SKU, EAN oder Lagerplatz"
            aria-label="Suchen"
            className="pl-9"
          />
        </div>
        {multi ? (
          <select
            name="lager"
            defaultValue={selected?.id ?? ""}
            aria-label="Lager"
            className="block min-h-11 rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
          >
            <option value="">Alle Lager</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        ) : null}
        <label className="flex min-h-11 items-center gap-2 rounded-control border border-border bg-surface px-3 text-sm">
          <input
            type="checkbox"
            name="niedrig"
            value="1"
            defaultChecked={lowOnly}
            className="size-5 accent-brand"
          />
          Nur niedriger Bestand
        </label>
        <button type="submit" className={buttonClass("secondary")}>
          Filtern
        </button>
      </form>

      {rows.length === 0 ? (
        <Card className="text-center text-muted">
          {selected
            ? `Im Lager „${selected.name}“ liegt nichts${lowOnly ? " mit niedrigem Bestand" : ""}.`
            : lowOnly
              ? "Kein Artikel am oder unter dem Mindestbestand."
              : "Noch keine Artikel."}
        </Card>
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {rows.map((r) => {
              const label = variantLabel(r.optionValues, r.productOptions);
              return (
                <li key={r.variantId}>
                  <Card className="flex items-center gap-3 p-4">
                    <Link href={`/lager/${r.variantId}`} className="min-w-0 flex-1">
                      <p className="truncate font-medium">{r.productTitle}</p>
                      <p className="truncate text-sm text-muted">
                        {label ? `${label} · ` : ""}
                        <span className="font-mono">{r.sku}</span>
                        {binOf(r.bins) ? (
                          <span className="font-mono"> · Platz {binOf(r.bins)}</span>
                        ) : null}
                      </p>
                      <p className="mt-1 flex items-center gap-2 text-sm">
                        <span className="font-mono text-lg font-semibold">{r.onHand}</span>
                        {r.minStock !== null ? (
                          <span className="text-muted">Min. {r.minStock}</span>
                        ) : null}
                        <StockBadge low={r.low} onHand={r.onHand} />
                      </p>
                      {multi ? (
                        <p className="truncate text-xs text-muted">{breakdown(r.byWarehouse)}</p>
                      ) : null}
                    </Link>
                    <StockButton
                      target={{
                        variantId: r.variantId,
                        title: r.productTitle,
                        label,
                        sku: r.sku,
                        onHand: r.onHand,
                        stocks: stocksFor(warehouses, r.byWarehouse),
                        batchTracked: r.batchTracked,
                      }}
                    />
                  </Card>
                </li>
              );
            })}
          </ul>

          <Card className="hidden overflow-hidden p-0 md:block md:p-0">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Artikel</th>
                  <th className="px-4 py-2 font-medium">SKU</th>
                  <th className="px-4 py-2 font-medium">Lagerplatz</th>
                  <th className="px-4 py-2 text-right font-medium">
                    {multi ? "Im Shop" : "Bestand"}
                  </th>
                  <th className="px-4 py-2 text-right font-medium">Mindestbestand</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => {
                  const label = variantLabel(r.optionValues, r.productOptions);
                  return (
                    <tr key={r.variantId} className="hover:bg-surface-2">
                      <td className="px-4 py-2">
                        <Link
                          href={`/lager/${r.variantId}`}
                          className="font-medium hover:underline"
                        >
                          {r.productTitle}
                        </Link>
                        {label ? <span className="text-muted"> · {label}</span> : null}
                        {multi ? (
                          <span className="block text-xs text-muted">
                            {breakdown(r.byWarehouse)}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-2 font-mono">{r.sku}</td>
                      <td className="px-4 py-2 font-mono">{binOf(r.bins) ?? "–"}</td>
                      <td className="px-4 py-2 text-right font-mono font-semibold">{r.onHand}</td>
                      <td className="px-4 py-2 text-right font-mono text-muted">
                        {r.minStock ?? "–"}
                      </td>
                      <td className="px-4 py-2">
                        <StockBadge low={r.low} onHand={r.onHand} />
                      </td>
                      <td className="px-4 py-2 text-right">
                        <StockButton
                          className="min-h-9"
                          target={{
                            variantId: r.variantId,
                            title: r.productTitle,
                            label,
                            sku: r.sku,
                            onHand: r.onHand,
                            stocks: stocksFor(warehouses, r.byWarehouse),
                            batchTracked: r.batchTracked,
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </>
  );
}
