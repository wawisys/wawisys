import type { Metadata } from "next";
import Link from "next/link";
import {
  lastDays,
  marginPeriodError,
  marginReport,
  periodDays,
  schema,
  withTenant,
  type MarginArticle,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Alert, Button, Card, cn, Field, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Auswertung: Umsatz und Marge" };

const PRESETS = [7, 30, 90] as const;
const PERCENT = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const DAY = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "UTC" });

const percent = (v: number | null) => (v === null ? "–" : `${PERCENT.format(v)} %`);
const change = (v: number | null) =>
  v === null ? "kein Vergleich" : `${v > 0 ? "+" : ""}${PERCENT.format(v)} % zum Zeitraum davor`;
const day = (iso: string) => DAY.format(new Date(`${iso}T12:00:00Z`));

/**
 * Umsatz netto, Wareneinsatz, Rohertrag und Marge (Einkauf ausbauen). Einkaufspreise sieht nur, wer
 * Umsätze und den Einkauf sehen darf – Versand und Kundenservice nicht.
 */
export default async function MarginPage({
  searchParams,
}: {
  searchParams: Promise<{ tage?: string; von?: string; bis?: string }>;
}) {
  // Beide Rechte: Umsätze sehen und den Einkauf (eine Liste hieße „eins davon“)
  const { tenant } = await requirePermission("reports:read");
  await requirePermission("purchasing:read");
  const params = await searchParams;
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const custom = params.von || params.bis ? { from: params.von ?? "", to: params.bis ?? "" } : null;
  const customError = custom ? marginPeriodError(custom) : null;
  const preset = PRESETS.find((d) => String(d) === params.tage) ?? 30;
  const period = custom && !customError ? custom : lastDays(today, preset);

  const { report, live } = await withTenant(db, tenant.tenantId, async (tx) => {
    const shop = (await tx.select({ status: schema.shops.status }).from(schema.shops))[0];
    const live = shop?.status === "live";
    return { live, report: await marginReport(tx, period, { includeTest: !live }) };
  });
  const t = report.totals;
  const uncosted = t.revenue - t.costedRevenue;
  const tiles = [
    { label: "Umsatz netto", value: formatPrice(t.revenue), hint: change(report.change.revenue) },
    {
      label: "Wareneinsatz",
      value: formatPrice(t.cost),
      hint: uncosted > 0 ? `ohne ${formatPrice(uncosted)} Umsatz ohne EK` : "Einkaufspreis × Menge",
    },
    { label: "Rohertrag", value: formatPrice(t.profit), hint: change(report.change.profit) },
    {
      label: "Marge",
      value: percent(t.margin),
      hint: `${t.orders === 1 ? "1 Bestellung" : `${t.orders} Bestellungen`}`,
    },
  ];
  const top = report.articles.slice(0, 10);
  const bottom = report.articles.length > 10 ? [...report.articles].reverse().slice(0, 5) : [];
  const activePreset = custom && !customError ? null : preset;

  return (
    <>
      <PageHeader title="Auswertung" />
      <div className="space-y-4">
        <Card className="space-y-3">
          <nav aria-label="Zeitraum" className="flex flex-wrap gap-2">
            {PRESETS.map((d) => (
              <Link
                key={d}
                href={`/bestellungen/auswertung?tage=${d}`}
                aria-current={activePreset === d ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-md border border-border px-4 text-sm",
                  activePreset === d ? "bg-brand text-brand-contrast" : "hover:bg-surface-2",
                )}
              >
                {d} Tage
              </Link>
            ))}
          </nav>
          <form className="flex flex-wrap items-end gap-2" action="/bestellungen/auswertung">
            <Field label="Von" htmlFor="von">
              <Input id="von" name="von" type="date" defaultValue={period.from} />
            </Field>
            <Field label="Bis" htmlFor="bis">
              <Input id="bis" name="bis" type="date" defaultValue={period.to} />
            </Field>
            <Button type="submit" variant="secondary">
              Anzeigen
            </Button>
          </form>
          {customError ? <Alert tone="danger">{customError}</Alert> : null}
          <p className="text-sm text-muted">
            {day(period.from)} bis {day(period.to)} ({periodDays(period)} Tage) · bezahlte und
            versendete Bestellungen nach Zahlungstag, netto ohne Versandkosten, Rabatte und
            Rücksendungen abgezogen{live ? "" : " · vor der Eröffnung mit Testbestellungen"}.
          </p>
        </Card>

        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map((tile) => (
            <li key={tile.label}>
              <Card className="h-full space-y-1">
                <p className="text-sm text-muted">{tile.label}</p>
                <p className="text-2xl font-semibold tabular-nums">{tile.value}</p>
                <p className="text-xs text-muted">{tile.hint}</p>
              </Card>
            </li>
          ))}
        </ul>

        {t.estimated ? (
          <Alert tone="info">
            Für Bestellungen von vor dem Einkaufspreis-Update ist der EK geschätzt: wawisys hat dort
            einmalig den Einkaufspreis vom Tag des Updates eingetragen. Neue Bestellungen merken
            sich den EK beim Kauf.
          </Alert>
        ) : null}

        <ArticleTable
          title="Höchster Rohertrag"
          articles={top}
          empty="Noch keine Verkäufe mit EK."
        />
        {bottom.length > 0 ? (
          <ArticleTable title="Niedrigster Rohertrag" articles={bottom} empty="" />
        ) : null}

        {report.missing.length > 0 ? (
          <Card className="space-y-3">
            <h2 className="font-semibold">Verkauft ohne Einkaufspreis</h2>
            <p className="text-sm text-muted">
              Diese Artikel fehlen im Rohertrag. Trag beim Lieferanten einen EK ein – er gilt für
              alle Bestellungen ab dann.
            </p>
            <ul className="divide-y divide-border text-sm">
              {report.missing.slice(0, 20).map((a) => (
                <li key={a.key} className="flex flex-wrap items-baseline gap-x-3 py-2">
                  {a.variantId ? (
                    <Link href={`/lager/${a.variantId}`} className="font-medium hover:underline">
                      {a.title}
                    </Link>
                  ) : (
                    <span className="font-medium">{a.title}</span>
                  )}
                  <span className="text-muted">
                    <span className="font-mono">{a.sku}</span> · {a.missingQuantity} Stück
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}

function ArticleTable({
  title,
  articles,
  empty,
}: {
  title: string;
  articles: MarginArticle[];
  empty: string;
}) {
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">{title}</h2>
      {articles.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[34rem] text-sm tabular-nums">
            <thead className="text-left text-muted">
              <tr>
                <th className="py-2 pr-4 font-medium">Artikel</th>
                <th className="py-2 pr-4 text-right font-medium">Stück</th>
                <th className="py-2 pr-4 text-right font-medium">Umsatz netto</th>
                <th className="py-2 pr-4 text-right font-medium">Rohertrag</th>
                <th className="py-2 text-right font-medium">Marge</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {articles.map((a) => (
                <tr key={a.key}>
                  <td className="py-2 pr-4">
                    {a.variantId ? (
                      <Link href={`/lager/${a.variantId}`} className="hover:underline">
                        {a.title}
                      </Link>
                    ) : (
                      a.title
                    )}
                    <span className="block font-mono text-xs text-muted">
                      {a.sku}
                      {a.estimated ? " · EK geschätzt" : ""}
                    </span>
                  </td>
                  <td className="py-2 pr-4 text-right">{a.quantity}</td>
                  <td className="py-2 pr-4 text-right">{formatPrice(a.costedRevenue)}</td>
                  <td
                    className={cn("py-2 pr-4 text-right", a.profit < 0 ? "text-danger" : undefined)}
                  >
                    {formatPrice(a.profit)}
                  </td>
                  <td className="py-2 text-right">{percent(a.margin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
