import type { Metadata } from "next";
import Link from "next/link";
import {
  listWarehouses,
  RESTOCK_PRIVACY_TEXT,
  restockAlertsEnabled,
  warehouseSummaries,
  withTenant,
} from "@wawisys/db";
import { Badge, Button, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { setDefaultWarehouseAction } from "./actions";
import { RestockForm } from "./restock-form";
import { DeleteWarehouse, WarehouseForm } from "./warehouse-form";

export const metadata: Metadata = { title: "Lager – Einstellungen" };

/**
 * Lager verwalten (Len, 02.11.): anlegen, Adresse, „Für den Shop“, Standard-Lager, löschen.
 * Bestand ansehen und buchen geht unter „Lager“ im Menü.
 */
export default async function WarehouseSettingsPage() {
  const { tenant } = await requirePermission("settings:write");
  const { warehouses, summaries, restock } = await withTenant(db, tenant.tenantId, async (tx) => ({
    warehouses: await listWarehouses(tx, tenant.tenantId),
    summaries: await warehouseSummaries(tx),
    restock: await restockAlertsEnabled(tx),
  }));

  return (
    <>
      <PageHeader title="Lager" />
      <div className="space-y-6">
        <p className="text-sm text-muted">
          Verkäufe buchen zuerst vom Standard-Lager ab, dann von den anderen Shop-Lagern in dieser
          Reihenfolge; ein Storno geht dorthin zurück, woher die Ware kam. Bestand ansehen und
          buchen kannst du unter{" "}
          <Link href="/lager" className="font-medium text-text underline underline-offset-2">
            Lager
          </Link>
          .
        </p>

        <ul className="space-y-3">
          {warehouses.map((w) => {
            const summary = summaries.get(w.id);
            const address = [w.street, [w.postalCode, w.city].filter(Boolean).join(" ")]
              .filter(Boolean)
              .join(", ");
            return (
              <li key={w.id}>
                <Card className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-medium">{w.name}</h2>
                    {w.isDefault ? <Badge tone="brand">Standard</Badge> : null}
                    {w.sellable ? (
                      <Badge tone="neutral">Für den Shop</Badge>
                    ) : (
                      <Badge tone="warning">Nicht im Shop</Badge>
                    )}
                  </div>
                  <p className="text-sm text-muted">
                    {address ? `${address} · ` : ""}
                    {summary?.units ?? 0} Stück in {summary?.variants ?? 0}{" "}
                    {summary?.variants === 1 ? "Variante" : "Varianten"}
                  </p>
                  <details className="group">
                    <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand">
                      Bearbeiten
                    </summary>
                    <div className="space-y-4 pt-2">
                      <WarehouseForm warehouse={w} />
                      <div className="flex flex-wrap items-start gap-2 border-t border-border pt-4">
                        {!w.isDefault ? (
                          <form action={setDefaultWarehouseAction}>
                            <input type="hidden" name="id" value={w.id} />
                            <Button type="submit" variant="primary">
                              Zum Standard machen
                            </Button>
                          </form>
                        ) : null}
                        {!w.isDefault && !summary?.booked ? (
                          <DeleteWarehouse id={w.id} name={w.name} />
                        ) : null}
                      </div>
                      {!w.isDefault && summary?.booked ? (
                        <p className="text-xs text-muted">
                          Löschen geht nicht, weil hier schon gebucht wurde. Bestand umbuchen und
                          „Für den Shop“ ausschalten.
                        </p>
                      ) : null}
                    </div>
                  </details>
                </Card>
              </li>
            );
          })}
        </ul>

        <Card className="space-y-3">
          <h2 className="font-medium">Neues Lager</h2>
          <WarehouseForm warehouse={null} />
        </Card>

        <Card className="space-y-3">
          <h2 className="font-medium">Mail „Wieder da“</h2>
          <p className="text-sm text-muted">
            An ausverkauften Artikeln können Kunden ihre E-Mail-Adresse hinterlassen. Sie bestätigen
            sie per Link und bekommen genau eine Mail, sobald wieder Ware da ist. Danach löscht
            wawisys die Adresse. Wie viele warten, steht am Artikel und im Bestellvorschlag.
          </p>
          <RestockForm enabled={restock} />
          <details className="text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">
              Baustein für deine Datenschutzerklärung
            </summary>
            <p className="mb-2 text-muted">
              Übernimm diesen Text unter Einstellungen → Rechtstexte in deine Datenschutzerklärung
              und lass ihn bei Bedarf prüfen.
            </p>
            <textarea
              readOnly
              rows={10}
              value={RESTOCK_PRIVACY_TEXT}
              aria-label="Baustein „Wieder da“ für die Datenschutzerklärung"
              className="w-full rounded-control border border-border bg-bg p-3 font-mono text-xs"
            />
          </details>
        </Card>
      </div>
    </>
  );
}
