import type { Metadata } from "next";
import Link from "next/link";
import {
  getReorderSettings,
  reorderSuggestions,
  withTenant,
  type ReorderSuggestion,
} from "@wawisys/db";
import { COVERAGE_CHOICES, coverageLabel, perWeek, seasonLabel } from "@wawisys/db/reorder";
import { formatPrice } from "@wawisys/db/catalog";
import { Alert, Button, Card, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { createPurchaseOrderAction, setCoverageAction } from "../actions";
import { StateForm } from "../forms";

export const metadata: Metadata = { title: "Bestellvorschlag" };

/**
 * Was bis zum Eintreffen der Ware nicht mehr reicht – aus Abverkauf der letzten 90 Tage,
 * Abo-Lieferungen und Mindestbestand (K3), abzüglich dessen, was schon bestellt ist; gruppiert
 * nach Hauptlieferant. Je Lieferant wird daraus mit einem Klick ein Entwurf.
 */
export default async function SuggestionPage() {
  const context = await requirePermission("purchasing:read");
  const { suggestions, settings } = await withTenant(db, context.tenant.tenantId, async (tx) => ({
    suggestions: await reorderSuggestions(tx),
    settings: await getReorderSettings(tx),
  }));
  const coverage = settings.coverageDays;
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
        Vorgeschlagen wird, was bis zum Eintreffen der Ware nicht mehr reicht: Abverkauf der letzten
        90 Tage (ohne Abos) und kommende Abo-Lieferungen während der Lieferzeit des Lieferanten,
        dazu der Mindestbestand als Puffer. Die Menge reicht danach noch {coverageLabel(coverage)} –
        mindestens bis „Auffüllen bis“, abzüglich schon bestellter Ware und mindestens die
        Mindestmenge des Lieferanten.{" "}
        {settings.seasonal
          ? "Mit „Saison aus dem Vorjahr“ zählt der Abverkauf so viel mehr oder weniger, wie er vor einem Jahr im kommenden Zeitraum gegenüber den 90 Tagen davor stieg oder fiel. "
          : ""}
        Lieferzeit und Lieferanten stellst du unter Einkauf → Lieferanten ein, Mindestbestand und
        „Auffüllen bis“ im Lager beim Artikel.
      </p>
      {write ? (
        <Card className="mb-4">
          <StateForm action={setCoverageAction} className="flex flex-wrap items-end gap-3">
            <label className="min-w-48 flex-1 text-sm">
              <span className="mb-1 block font-medium">Reichweite nach dem Eintreffen</span>
              <select
                name="coverageDays"
                defaultValue={coverage}
                className="min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
              >
                {COVERAGE_CHOICES.map((days) => (
                  <option key={days} value={days}>
                    {coverageLabel(days)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="seasonal"
                defaultChecked={settings.seasonal}
                className="size-5 accent-brand"
              />
              Saison aus dem Vorjahr berücksichtigen
            </label>
            <Button type="submit" variant="secondary">
              Speichern
            </Button>
          </StateForm>
        </Card>
      ) : null}

      {suggestions.length === 0 ? (
        <Card className="text-center text-muted">
          Nichts nachzubestellen – der Bestand reicht bis zum Eintreffen neuer Ware, oder sie ist
          schon bestellt.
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
              Bestand {r.onHand}
              {r.minStock !== null ? ` · Min. ${r.minStock}` : ""}
              {r.targetStock !== null ? ` · auffüllen bis ${r.targetStock}` : ""}
              {r.onOrder > 0 ? ` · bestellt ${r.onOrder}` : ""}
            </p>
            {r.demand > 0 ? (
              <p className="text-sm text-muted">
                {r.sold > 0
                  ? `Verkauft ${r.sold} in ${r.windowDays} Tagen (${perWeek(r.sold, r.windowDays)})`
                  : "Keine Einzelverkäufe"}
                {r.seasonFactor !== null ? ` · Saison ${seasonLabel(r.seasonFactor)}` : ""}
                {r.subscriptionNeed > 0 ? ` · Abos ${r.subscriptionNeed}` : ""}
                {r.leadTimeDays !== null
                  ? ` · Lieferzeit ${r.leadTimeDays} Tage`
                  : " · ohne Lieferzeit"}
                {` · Bedarf ${r.demand}`}
              </p>
            ) : null}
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
