import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import {
  listPurchaseOrders,
  PURCHASE_STATUS_LABELS,
  PURCHASE_STATUSES,
  purchaseNumber,
  reorderSuggestions,
  withTenant,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Badge, buttonClass, Card, cn } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { formatDay, STATUS_TONES } from "./ui";

export const metadata: Metadata = { title: "Einkauf" };

const FILTERS = [
  { key: "open", label: "Offen" },
  { key: "draft", label: "Entwürfe" },
  { key: "done", label: "Erledigt" },
  { key: "all", label: "Alle" },
] as const;

const filterSchema = z.enum(["open", "all", ...PURCHASE_STATUSES]).catch("open");

export default async function PurchasingPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const context = await requirePermission("purchasing:read");
  const { tenant } = context;
  const filter = filterSchema.parse((await searchParams).status);
  const { orders, suggestions } = await withTenant(db, tenant.tenantId, async (tx) => ({
    orders: await listPurchaseOrders(tx, { status: filter === "all" ? undefined : filter }),
    suggestions: (await reorderSuggestions(tx)).length,
  }));
  const write = allowed(context, "purchasing:write");

  return (
    <>
      <SectionTabs section="artikel" current="einkauf" />
      <PageHeader title="Einkauf">
        <div className="flex flex-wrap gap-2">
          <Link href="/einkauf/lieferanten" className={buttonClass("secondary")}>
            Lieferanten
          </Link>
          <Link href="/einkauf/lagerwert" className={buttonClass("secondary")}>
            Lagerwert
          </Link>
          {write ? (
            <Link href="/einkauf/neu" className={buttonClass("secondary")}>
              Neue Bestellung
            </Link>
          ) : null}
        </div>
      </PageHeader>

      <Link
        href="/einkauf/vorschlag"
        className="mb-4 flex min-h-11 items-center justify-between gap-3 rounded-card border border-border bg-surface p-4 hover:bg-surface-2"
      >
        <span>
          <span className="block font-medium">Bestellvorschlag</span>
          <span className="text-sm text-muted">
            {suggestions === 0
              ? "Kein Artikel am oder unter dem Mindestbestand – oder schon bestellt."
              : `${suggestions} ${suggestions === 1 ? "Artikel sollte" : "Artikel sollten"} nachbestellt werden.`}
          </span>
        </span>
        {suggestions > 0 ? <Badge tone="warning">{suggestions}</Badge> : null}
      </Link>

      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === "open" ? "/einkauf" : `/einkauf?status=${f.key}`}
            aria-current={filter === f.key ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center rounded-control border px-4 text-sm",
              filter === f.key
                ? "border-transparent bg-brand-soft font-medium text-brand"
                : "border-border bg-surface text-muted",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {orders.length === 0 ? (
        <Card className="text-center text-muted">
          {filter === "open"
            ? "Keine offenen Bestellungen beim Lieferanten."
            : "Keine Bestellungen in dieser Ansicht."}
        </Card>
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-border">
            {orders.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/einkauf/${o.id}`}
                  className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-2"
                >
                  <span className="font-mono font-semibold">{purchaseNumber(o.number)}</span>
                  <span className="min-w-0 flex-1 truncate">{o.supplierName}</span>
                  <Badge tone={STATUS_TONES[o.status]}>{PURCHASE_STATUS_LABELS[o.status]}</Badge>
                  <span className="w-full text-sm text-muted sm:w-auto">
                    {o.lineCount} {o.lineCount === 1 ? "Position" : "Positionen"}
                    {o.totalNet > 0 ? ` · ${formatPrice(o.totalNet)} netto` : ""}
                    {o.status === "ordered" || o.status === "partial"
                      ? ` · erwartet ${formatDay(o.expectedAt)} · offen ${o.openQuantity}`
                      : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
