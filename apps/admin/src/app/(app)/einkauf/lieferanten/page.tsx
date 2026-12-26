import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { listSuppliers, withTenant } from "@wawisys/db";
import { Badge, buttonClass, Card, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Lieferanten" };

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requirePermission("purchasing:read");
  const { q } = await searchParams;
  const suppliers = await withTenant(db, context.tenant.tenantId, (tx) => listSuppliers(tx, { q }));

  return (
    <>
      <PageHeader title="Lieferanten">
        {allowed(context, "purchasing:write") ? (
          <>
            <Link href="/einkauf/lieferanten/import" className={buttonClass("secondary")}>
              Importieren
            </Link>
            <Link href="/einkauf/lieferanten/neu" className={buttonClass("primary")}>
              Neuer Lieferant
            </Link>
          </>
        ) : null}
      </PageHeader>
      <form role="search" className="relative mb-4">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        />
        <Input
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Name, E-Mail oder Kundennummer"
          aria-label="Suchen"
          className="pl-9"
        />
      </form>
      {suppliers.length === 0 ? (
        <Card className="text-center text-muted">
          {q
            ? "Kein Lieferant gefunden."
            : "Noch keine Lieferanten. Lege die Firmen an, bei denen du Ware einkaufst – einzeln oder per Datei über „Importieren“."}
        </Card>
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-border">
            {suppliers.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/einkauf/lieferanten/${s.id}`}
                  className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.name}</span>
                    <span className="block truncate text-sm text-muted">
                      {[s.contactName, s.email, s.phone].filter(Boolean).join(" · ") || "–"}
                    </span>
                  </span>
                  {s.active ? null : <Badge>inaktiv</Badge>}
                  <span className="text-sm text-muted">
                    {s.itemCount} Artikel
                    {s.openOrders > 0 ? ` · ${s.openOrders} offen` : ""}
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
