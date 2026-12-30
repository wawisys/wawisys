import type { Metadata } from "next";
import { listWarehouses, withTenant } from "@wawisys/db";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { ScanSession } from "../scan-session";

export const metadata: Metadata = { title: "Wareneingang scannen" };

export default async function Page() {
  const { tenant } = await requirePermission("stock:write");
  const warehouses = await withTenant(db, tenant.tenantId, (tx) =>
    listWarehouses(tx, tenant.tenantId),
  );
  return (
    <>
      <PageHeader title="Wareneingang scannen" />
      <div className="max-w-3xl space-y-4">
        <p className="-mt-2 text-sm text-muted">
          Für Ware ohne Bestellung beim Lieferanten, z. B. Rücksendungen oder Nachlieferungen. Jeder
          Scan zählt eins hoch; am Ende buchst du alles auf einmal als „Wareneingang“ ein. Für
          Lieferungen zu einer Bestellung öffne die Bestellung unter „Einkauf“ und tippe dort „Mit
          Scanner zählen“.
        </p>
        <ScanSession
          mode="eingang"
          warehouses={warehouses.map((w) => ({ id: w.id, name: w.name, isDefault: w.isDefault }))}
        />
      </div>
    </>
  );
}
