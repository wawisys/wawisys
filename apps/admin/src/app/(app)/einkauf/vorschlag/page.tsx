import type { Metadata } from "next";
import Link from "next/link";
import { reorderSuggestions, withTenant, type ReorderSuggestion } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Alert, Button, Card, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { createPurchaseOrderAction } from "../actions";
import { StateForm } from "../forms";

export const metadata: Metadata = { title: "Bestellvorschlag" };

/**
 * Alles am oder unter dem Mindestbestand, abzüglich dessen, was schon bestellt ist – gruppiert
 * nach Hauptlieferant. Je Lieferant wird daraus mit einem Klick ein Entwurf.
 */
export default async function SuggestionPage() {
  const context = await requirePermission("purchasing:read");
  const suggestions = await withTenant(db, context.tenant.tenantId, (tx) => reorderSuggestions(tx));
  const write = allowed(context, "purchasing:write");
  const groups = new Map<string, { name: string | null; rows: ReorderSuggestion[] }>();
  for (const s of suggestions) {
    const key = s.supplier?.id ?? "";
    const group = groups.get(key) ?? { name: s.supplier?.name ?? null, rows: [] };
    group.rows.push(s);
    groups.set(key, group);
  }
  // Ohne Lieferant zuletzt
  const ordered = [...groups.entries()].sort(([a, x], [b, y]) =>
    a === "" ? 1 : b === "" ? -1 : (x.name ?? "").localeCompare(y.name ?? "", "de"),
  );

  return (
    <>
      <PageHeader title="Bestellvorschlag" />
      <p className="mb-4 text-sm text-muted">
        Artikel am oder unter dem Mindestbestand. Vorgeschlagen wird die Menge bis „Auffüllen bis“
        (sonst doppelter Mindestbestand), abzüglich schon bestellter Ware und mindestens die
        Mindestmenge des Lieferanten. Mindestbestand, Zielbestand und Lieferanten stellst du im
        Lager beim Artikel ein.
      </p>

      {suggestions.length === 0 ? (
        <Card className="text-center text-muted">
          Nichts nachzubestellen – kein Artikel mit Mindestbestand liegt darunter, oder er ist schon
          bestellt.
        </Card>
      ) : (
        <div className="space-y-4">
          {ordered.map(([supplierId, group]) => (
            <Card key={supplierId || "none"} className="space-y-3">
              <h2 className="font-semibold">
                {supplierId ? (
                  <Link href={`/einkauf/lieferanten/${supplierId}`} className="hover:underline">
                    {group.name}
                  </Link>
                ) : (
                  "Ohne Lieferant"
                )}
              </h2>
              {supplierId ? null : (
                <Alert tone="info">
                  Diesen Artikeln ist noch kein aktiver Lieferant zugeordnet. Öffne den Artikel und
                  ordne unter „Einkauf“ einen Lieferanten zu.
                </Alert>
              )}
              <SuggestionRows
                rows={group.rows}
                supplierId={supplierId}
                editable={write && Boolean(supplierId)}
              />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function SuggestionRows({
  rows,
  supplierId,
  editable,
}: {
  rows: ReorderSuggestion[];
  supplierId: string;
  editable: boolean;
}) {
  const list = (
    <ul className="divide-y divide-border">
      {rows.map((r) => (
        <li key={r.variantId} className="flex flex-wrap items-center gap-3 py-2">
          <div className="min-w-0 flex-1">
            <Link href={`/lager/${r.variantId}`} className="font-medium hover:underline">
              {r.title}
            </Link>
            <p className="text-sm text-muted">
              <span className="font-mono">{r.sku}</span>
              {r.supplierSku ? ` · beim Lieferanten ${r.supplierSku}` : ""}
              {r.purchasePrice !== null ? ` · EK ${formatPrice(r.purchasePrice)}` : ""}
            </p>
            <p className="text-sm text-muted">
              Bestand {r.onHand} · Min. {r.minStock}
              {r.targetStock !== null ? ` · auffüllen bis ${r.targetStock}` : ""}
              {r.onOrder > 0 ? ` · bestellt ${r.onOrder}` : ""}
            </p>
          </div>
          {editable ? (
            <>
              <input type="hidden" name="variant" value={r.variantId} />
              <Input
                name={`qty-${r.variantId}`}
                aria-label={`Menge ${r.title}`}
                inputMode="numeric"
                defaultValue={r.quantity}
                className="w-24 text-right font-mono"
              />
            </>
          ) : (
            <span className="font-mono font-semibold">{r.quantity}</span>
          )}
        </li>
      ))}
    </ul>
  );
  if (!editable) return list;
  return (
    <StateForm action={createPurchaseOrderAction} className="space-y-3">
      <input type="hidden" name="supplierId" value={supplierId} />
      {list}
      <Button type="submit">Bestellung anlegen</Button>
      <p className="text-sm text-muted">
        Es entsteht ein Entwurf – den kannst du noch ändern, bevor du ihn als bestellt markierst.
      </p>
    </StateForm>
  );
}
