import type { Metadata } from "next";
import Link from "next/link";
import {
  getPriceRules,
  listCategories,
  priceSuggestions,
  recentPriceChanges,
  withTenant,
  type PriceSuggestion,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { PRICE_SKIP_LABELS, PRICE_UNDO_DAYS } from "@wawisys/db/price-rules";
import { Badge, Button, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { AutomatTabs } from "../tabs";
import { ApplyPricesForm, PriceRuleForm, UndoPricesForm } from "./forms";

/*
 * KI Automat Sprint 8 – Preisvorschläge: nach Reichweite senken oder erhöhen, nie unter die
 * Mindestmarge, höchstens 10 % je Schritt, immer mit Freigabe, Rückgängig mit einem Klick. Im
 * Shop ändert sich nur der Preis – keine Rabattwerbung (Len, 28.12.).
 */

export const metadata: Metadata = { title: "Preise – KI Automat" };

const day = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);

const pct = (value: number | null) => (value === null ? "–" : `${Math.round(value)} %`);

export default async function PricesPage() {
  const context = await requirePermission("automations:approve");
  const canApply = allowed(context, "products:write");
  const canRules = allowed(context, "automations:write");
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => ({
    list: await priceSuggestions(tx),
    changes: await recentPriceChanges(tx),
    rules: await getPriceRules(tx),
    categories: (await listCategories(tx)).map((c) => ({ id: c.id, name: c.name })),
  }));
  const { suggestions, skipped } = data.list;
  const skippedText = (Object.keys(PRICE_SKIP_LABELS) as (keyof typeof PRICE_SKIP_LABELS)[])
    .filter((key) => skipped[key] > 0)
    .map((key) => `${skipped[key]} ${PRICE_SKIP_LABELS[key]}`)
    .join(", ");
  const open = data.categories.filter(
    (c) => !data.rules.categories.some((r) => r.categoryId === c.id),
  );
  const { standard } = data.rules;
  return (
    <>
      <PageHeader title="KI Automat" />
      <AutomatTabs context={context} current="preise" />
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Vorschläge nach Reichweite: Reicht der Bestand länger als {standard.lowerCoverageDays}{" "}
          Tage oder wurde {standard.idleDays} Tage nichts verkauft, schlägt wawisys{" "}
          {standard.stepPercent} % weniger vor; reicht er kürzer als Lieferzeit +{" "}
          {standard.raiseBufferDays} Tage bei mindestens {standard.raiseMinSales} Verkäufen,{" "}
          {standard.stepPercent} % mehr. Gerundet auf ,x9, nie unter {standard.minMarginPercent} %
          Marge, höchstens 10 % je Schritt, frühestens {standard.minGapDays} Tage nach der letzten
          Preisänderung. Ohne Einkaufspreis und bei laufendem MHD-Angebot gibt es keinen Vorschlag.
          Im Shop ändert sich nur der Preis – ohne Streichpreis.
        </p>

        <Card className="space-y-3" data-preisvorschlaege="">
          <h2 className="font-semibold">Vorschläge</h2>
          {canApply ? (
            <ApplyPricesForm count={suggestions.length}>
              {suggestions.length === 0 ? (
                <p className="text-sm text-muted">Gerade kein Vorschlag.</p>
              ) : (
                <SuggestionList rows={suggestions} selectable />
              )}
            </ApplyPricesForm>
          ) : suggestions.length === 0 ? (
            <p className="text-sm text-muted">Gerade kein Vorschlag.</p>
          ) : (
            <SuggestionList rows={suggestions} selectable={false} />
          )}
          {skippedText ? <p className="text-sm text-muted">Ausgelassen: {skippedText}.</p> : null}
        </Card>

        <Card className="space-y-2">
          <h2 className="font-semibold">Zuletzt übernommen</h2>
          {data.changes.length === 0 ? (
            <p className="text-sm text-muted">Noch keine Preisänderung aus Vorschlägen.</p>
          ) : (
            <UndoPricesForm>
              <ul className="divide-y divide-border">
                {data.changes.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center gap-3 py-2"
                    data-preisaenderung=""
                  >
                    <div className="min-w-0 flex-1 text-sm">
                      <Link href={`/lager/${c.variantId}`} className="font-medium hover:underline">
                        {c.title}
                      </Link>
                      <p className="text-muted">
                        {formatPrice(c.oldPrice)} → {formatPrice(c.newPrice)} · {day(c.approvedAt)}
                        {c.undoneAt ? ` · rückgängig am ${day(c.undoneAt)}` : ""}
                      </p>
                    </div>
                    {c.undoable && canApply ? (
                      <Button type="submit" name="id" value={c.id} variant="secondary">
                        Rückgängig
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </UndoPricesForm>
          )}
          <p className="text-sm text-muted">
            Rückgängig geht {PRICE_UNDO_DAYS} Tage lang, solange der Preis nicht anders geändert
            wurde.
          </p>
        </Card>

        {canRules ? (
          <Card className="space-y-4" data-preisregeln="">
            <h2 className="font-semibold">Regeln</h2>
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Standard für alle Artikel</h3>
              <PriceRuleForm idPrefix="standard" values={standard} />
            </section>
            {data.rules.categories.map((r) => (
              <details key={r.categoryId} className="border-t border-border pt-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">
                  {r.name}: {r.values.minMarginPercent} % Marge, {r.values.stepPercent} % je Schritt
                </summary>
                <PriceRuleForm
                  idPrefix={`rule-${r.categoryId}`}
                  categoryId={r.categoryId}
                  values={r.values}
                />
              </details>
            ))}
            {open.length > 0 ? (
              <details className="border-t border-border pt-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm text-brand">
                  Abweichung für eine Kategorie
                </summary>
                <PriceRuleForm idPrefix="new-rule" values={standard} categories={open} />
              </details>
            ) : null}
          </Card>
        ) : null}
      </div>
    </>
  );
}

function SuggestionList({ rows, selectable }: { rows: PriceSuggestion[]; selectable: boolean }) {
  return (
    <ul className="divide-y divide-border">
      {rows.map((r) => {
        const pick = `${r.variantId}:${r.newPrice}`;
        return (
          <li key={r.variantId} className="flex flex-wrap items-start gap-3 py-3" data-vorschlag="">
            {selectable ? (
              <input
                type="checkbox"
                name="pick"
                value={pick}
                aria-label={`${r.title} auswählen`}
                className="mt-3 size-5 accent-brand"
              />
            ) : null}
            <div className="min-w-0 flex-1 space-y-1 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <Link href={`/artikel/${r.productId}`} className="font-medium hover:underline">
                  {r.title}
                </Link>
                <Badge tone={r.direction === "lower" ? "info" : "brand"}>
                  {r.direction === "lower" ? "senken" : "erhöhen"}
                </Badge>
              </p>
              <p className="font-mono">
                {formatPrice(r.priceGross)} → <strong>{formatPrice(r.newPrice)}</strong>
              </p>
              <p className="text-muted">
                {r.why} · Marge {pct(r.marginOld)} → {pct(r.marginNew)}
                {r.category ? ` · ${r.category}` : ""}
              </p>
              {r.direction === "lower" ? (
                <p className="text-muted" data-dreissig-tage="">
                  {r.lowest30 !== null
                    ? `Niedrigster Preis der letzten 30 Tage: ${formatPrice(r.lowest30)}`
                    : "Kein Preisverlauf der letzten 30 Tage – nicht als Rabatt bewerben."}
                </p>
              ) : null}
              <details data-rechnung="">
                <summary className="flex min-h-11 cursor-pointer items-center text-brand">
                  Rechnung
                </summary>
                <ol className="list-decimal space-y-1 pb-2 pl-5 text-muted">
                  {r.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </details>
            </div>
            {selectable ? (
              <Button type="submit" name="only" value={pick} variant="secondary">
                Übernehmen
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
