import type { Metadata } from "next";
import Link from "next/link";
import { stockForecast, withTenant } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Card, cn } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Bestandsprognose" };

/** Bestandsprognose (Sprint S5): Bedarf aus Abos für 7 oder 30 Tage gegen den Bestand */
export default async function ForecastPage({
  searchParams,
}: {
  searchParams: Promise<{ tage?: string }>;
}) {
  const { tenant } = await requirePermission("subscriptions:read");
  const days = (await searchParams).tage === "30" ? 30 : 7;
  const { rows, tomorrow } = await withTenant(db, tenant.tenantId, (tx) => stockForecast(tx, days));
  return (
    <>
      <PageHeader title="Bestandsprognose" />
      <div className="mb-4 flex gap-2">
        {[7, 30].map((d) => (
          <Link
            key={d}
            href={`/abos/prognose?tage=${d}`}
            className={cn(
              "inline-flex min-h-11 items-center rounded-full border px-4 text-sm",
              days === d
                ? "border-brand bg-brand-soft font-medium text-brand"
                : "border-border bg-surface",
            )}
          >
            {d} Tage
          </Link>
        ))}
      </div>
      <Card className="mb-6 space-y-2">
        <h2 className="font-medium">Bedarf aus Abos in {days} Tagen</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">Keine Abo-Lieferungen in diesem Zeitraum.</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {rows.map((r) => {
              const short = r.needed > r.stock;
              return (
                <li
                  key={r.variantId}
                  className="flex flex-wrap items-center justify-between gap-x-4 py-2"
                >
                  <span>
                    <span className="block">{r.title}</span>
                    <span className="block font-mono text-xs text-muted">{r.sku}</span>
                  </span>
                  <span className={cn("tabular-nums", short && "font-medium text-danger")}>
                    braucht {r.needed} in {r.deliveries}{" "}
                    {r.deliveries === 1 ? "Lieferung" : "Lieferungen"} · Bestand {r.stock}
                    {short ? ` · fehlen ${r.needed - r.stock}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Card className="space-y-2">
        <h2 className="font-medium">Lieferungen von morgen</h2>
        {tomorrow.length === 0 ? (
          <p className="text-sm text-muted">Morgen ist keine Abo-Lieferung fällig.</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {tomorrow.map((t) => (
              <li
                key={t.contractId}
                className="flex flex-wrap items-center justify-between gap-x-4 py-2"
              >
                <Link
                  href={`/abos/${t.contractId}`}
                  className="min-h-11 content-center hover:underline"
                >
                  Abo {t.number} · {t.name} · {t.items}
                </Link>
                <span className="tabular-nums">
                  {t.total !== null ? formatPrice(t.total) : "–"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
