import type { Metadata } from "next";
import Link from "next/link";
import { stockValueReport, withTenant } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Alert, Button, buttonClass, Card, Field, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { stockValueDay } from "@/lib/stock-value";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Lagerwert zum Stichtag" };

const DAY = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeZone: "UTC" });

/**
 * Lagerwert zum Stichtag (Einkauf ausbauen): Bestand am Ende des Tages aus dem Lagerjournal ×
 * Einkaufspreis netto – die Liste, die der Steuerberater zur Inventur braucht.
 */
export default async function StockValuePage({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string }>;
}) {
  const { tenant } = await requirePermission("purchasing:read");
  const { day, error } = stockValueDay((await searchParams).tag);
  const report = await withTenant(db, tenant.tenantId, (tx) => stockValueReport(tx, day));
  const query = `tag=${day}`;
  // Auf der Seite die wertvollsten 100, vollständig in CSV und PDF
  const shown = [...report.rows].sort((a, b) => (b.value ?? -1) - (a.value ?? -1)).slice(0, 100);

  return (
    <>
      <PageHeader title="Lagerwert" />
      <div className="space-y-4">
        <Card className="space-y-3">
          <form className="flex flex-wrap items-end gap-2" action="/einkauf/lagerwert">
            <Field label="Stichtag" htmlFor="tag">
              <Input id="tag" name="tag" type="date" defaultValue={day} />
            </Field>
            <Button type="submit" variant="secondary">
              Anzeigen
            </Button>
          </form>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <p className="text-sm text-muted">
            Bestand am Ende des {DAY.format(new Date(`${day}T12:00:00Z`))} je Artikel und Lager, aus
            dem Lagerjournal zurückgerechnet – auch Ware in nicht verkaufbaren Lagern und
            abgelaufene Chargen. Bewertet mit dem Einkaufspreis netto, der an diesem Tag galt:
            Hauptlieferant, sonst der letzte Wareneingang. Liegt der Tag vor dem Beginn der
            Preishistorie (26.12.2026), gilt der letzte Wareneingang davor, sonst der früheste
            bekannte Preis – markiert als „geschätzt“.
          </p>
        </Card>

        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <li>
            <Card className="h-full space-y-1">
              <p className="text-sm text-muted">Lagerwert netto</p>
              <p className="text-2xl font-semibold tabular-nums">{formatPrice(report.total)}</p>
            </Card>
          </li>
          <li>
            <Card className="h-full space-y-1">
              <p className="text-sm text-muted">Stück im Lager</p>
              <p className="text-2xl font-semibold tabular-nums">{report.quantity}</p>
            </Card>
          </li>
          <li>
            <Card className="h-full space-y-1">
              <p className="text-sm text-muted">Ohne Einkaufspreis</p>
              <p className="text-2xl font-semibold tabular-nums">{report.missing}</p>
              <p className="text-xs text-muted">Positionen, nicht im Wert enthalten</p>
            </Card>
          </li>
          {report.estimated > 0 ? (
            <li>
              <Card className="h-full space-y-1">
                <p className="text-sm text-muted">EK geschätzt</p>
                <p className="text-2xl font-semibold tabular-nums">{report.estimated}</p>
                <p className="text-xs text-muted">Positionen vor Beginn der Preishistorie</p>
              </Card>
            </li>
          ) : null}
        </ul>

        <div className="flex flex-wrap gap-2">
          <a
            href={`/einkauf/lagerwert/export?${query}&format=csv`}
            className={buttonClass("secondary")}
          >
            CSV herunterladen
          </a>
          <a
            href={`/einkauf/lagerwert/export?${query}&format=pdf`}
            target="_blank"
            rel="noopener"
            className={buttonClass("secondary")}
          >
            PDF öffnen
          </a>
        </div>

        <Card className="space-y-3">
          <h2 className="font-semibold">Positionen ({report.rows.length})</h2>
          {report.rows.length > shown.length ? (
            <p className="text-sm text-muted">
              Hier die {shown.length} mit dem höchsten Wert – alle {report.rows.length} stehen in
              CSV und PDF.
            </p>
          ) : null}
          {report.rows.length === 0 ? (
            <p className="text-sm text-muted">An diesem Tag lag nichts im Lager.</p>
          ) : (
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table className="w-full min-w-[36rem] text-sm tabular-nums">
                <thead className="text-left text-muted">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Artikel</th>
                    <th className="py-2 pr-4 font-medium">Lager</th>
                    <th className="py-2 pr-4 text-right font-medium">Bestand</th>
                    <th className="py-2 pr-4 text-right font-medium">EK netto</th>
                    <th className="py-2 text-right font-medium">Wert</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shown.map((r) => (
                    <tr key={`${r.variantId}-${r.warehouse}`}>
                      <td className="py-2 pr-4">
                        <Link href={`/lager/${r.variantId}`} className="hover:underline">
                          {r.title}
                        </Link>
                        <span className="block font-mono text-xs text-muted">{r.sku}</span>
                      </td>
                      <td className="py-2 pr-4">{r.warehouse}</td>
                      <td className="py-2 pr-4 text-right">{r.quantity}</td>
                      <td className="py-2 pr-4 text-right">
                        {r.unitCost === null ? "fehlt" : formatPrice(r.unitCost)}
                        {r.estimated ? (
                          <span className="block text-xs text-muted">geschätzt</span>
                        ) : null}
                      </td>
                      <td className="py-2 text-right">
                        {r.value === null ? "–" : formatPrice(r.value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
