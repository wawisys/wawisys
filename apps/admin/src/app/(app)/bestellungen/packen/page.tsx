import type { Metadata } from "next";
import Link from "next/link";
import { MAX_PACKING_ORDERS, ordersToPack, withTenant } from "@wawisys/db";
import { ClipboardList, FileText } from "lucide-react";
import { Badge, Button, buttonClass, Card } from "@wawisys/ui";
import { formatDate } from "@/components/order-badges";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Packen" };

/**
 * Packen (Phase L): bezahlte Bestellungen mit Versand, älteste zuerst. Anhaken, dann die
 * Packliste (alles summiert) oder alle Lieferscheine in einem PDF drucken. Ein schlichtes
 * GET-Formular in einem neuen Tab – die Auswahl bleibt hier stehen.
 */
export default async function PackPage() {
  const { tenant } = await requirePermission("orders:ship");
  const orders = await withTenant(db, tenant.tenantId, (tx) => ordersToPack(tx));

  return (
    <>
      <PageHeader title="Packen">
        <Link href="/bestellungen?status=paid" className={buttonClass("secondary")}>
          Zu den Bestellungen
        </Link>
      </PageHeader>
      {orders.length === 0 ? (
        <Card className="text-center">
          <p className="text-muted">Keine bezahlte Bestellung wartet auf den Versand.</p>
        </Card>
      ) : (
        <form method="get" action="/bestellungen/packen/pdf" target="_blank" className="space-y-4">
          <p className="text-sm text-muted">
            Bezahlte Bestellungen mit Versand, älteste zuerst. Die Packliste zählt alles zusammen,
            was aus dem Lager kommt – Sets und Boxen mit ihrem Inhalt –, sortiert nach Lagerplatz.
            Lieferscheine ohne Preise, einer je Bestellung. Höchstens {MAX_PACKING_ORDERS} auf
            einmal.
          </p>
          <ul className="divide-y divide-border rounded-card border border-border bg-surface">
            {orders.map((o, i) => (
              <li key={o.id}>
                <label className="flex min-h-14 items-start gap-3 px-4 py-3">
                  <input
                    type="checkbox"
                    name="ids"
                    value={o.id}
                    defaultChecked={i < MAX_PACKING_ORDERS}
                    className="mt-0.5 size-5 shrink-0 accent-brand"
                  />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block font-medium">
                      <span className="font-mono">{o.number}</span> · {o.shippingAddress.name}
                    </span>
                    <span className="block text-muted">
                      {formatDate(o.createdAt)} · {o.shippingAddress.country} · {o.items} Artikel
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1">
                    {o.giftInfo ? <Badge tone="brand">Geschenk</Badge> : null}
                    {o.test ? <Badge tone="warning">Test</Badge> : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" name="art" value="packliste" className="w-full sm:w-auto">
              <ClipboardList aria-hidden className="size-4" />
              Packliste drucken (PDF)
            </Button>
            <Button
              type="submit"
              name="art"
              value="lieferscheine"
              variant="secondary"
              className="w-full sm:w-auto"
            >
              <FileText aria-hidden className="size-4" />
              Lieferscheine drucken (PDF)
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
