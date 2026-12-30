import type { Metadata } from "next";
import { listWarehouses, withTenant } from "@wawisys/db";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { ScanSession } from "../scan-session";

export const metadata: Metadata = { title: "Inventur" };

export default async function Page() {
  const { tenant } = await requirePermission("stock:write");
  const warehouses = await withTenant(db, tenant.tenantId, (tx) =>
    listWarehouses(tx, tenant.tenantId),
  );
  return (
    <>
      <PageHeader title="Inventur" />
      <div className="max-w-3xl space-y-4">
        <p className="-mt-2 text-sm text-muted">
          Regal für Regal durchscannen: Jeder Scan zählt eins hoch, daneben steht der Bestand im
          Lager. Mit „Gezählte Mengen übernehmen“ wird jede Abweichung als Korrektur „Inventur“
          gebucht – nur für die gescannten Artikel, alle anderen bleiben unverändert.
        </p>
        <ScanSession
          mode="inventur"
          warehouses={warehouses.map((w) => ({ id: w.id, name: w.name, isDefault: w.isDefault }))}
        />
      </div>
    </>
  );
}
