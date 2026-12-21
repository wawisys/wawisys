import type { Metadata } from "next";
import Link from "next/link";
import {
  ARCHIVE_KIND_LABELS,
  ARCHIVE_PAGE_SIZE,
  listArchivedDocuments,
  withTenant,
  type ArchiveKind,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Badge, Button, Card, cn, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { ARCHIVE_SOURCES, formatDay } from "@/lib/archive-format";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Archiv – Bestellungen" };

const KINDS: [ArchiveKind | "", string][] = [
  ["", "Alle"],
  ["order", "Aufträge"],
  ["invoice", "Rechnungen"],
  ["credit_note", "Gutschriften"],
];

/** Archiv aus dem alten System (Phase I): nur lesen, getrennt vom laufenden Geschäft */
export default async function ArchivePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; art?: string; seite?: string }>;
}) {
  const { tenant } = await requirePermission("orders:read");
  const params = await searchParams;
  const query = (params.q ?? "").slice(0, 100);
  const kind = KINDS.find(([k]) => k && k === params.art)?.[0] || undefined;
  const page = Math.max(1, Math.min(10_000, Number.parseInt(params.seite ?? "1", 10) || 1));
  const { items, total } = await withTenant(db, tenant.tenantId, (tx) =>
    listArchivedDocuments(tx, { query, kind, page }),
  );
  const pages = Math.max(1, Math.ceil(total / ARCHIVE_PAGE_SIZE));
  const href = (over: { art?: string; seite?: number }) => {
    const p = new URLSearchParams();
    if (query) p.set("q", query);
    const art = over.art ?? kind ?? "";
    if (art) p.set("art", art);
    if (over.seite && over.seite > 1) p.set("seite", String(over.seite));
    const s = p.toString();
    return s ? `/bestellungen/archiv?${s}` : "/bestellungen/archiv";
  };

  return (
    <>
      <PageHeader title="Archiv" />
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Aufträge, Rechnungen und Gutschriften aus dem alten System, nur zum Nachschlagen. Sie
          zählen nicht im Umsatz, im Bestand oder im DATEV-Export – gebucht sind sie dort, wo sie
          entstanden sind.
        </p>
        <form method="get" className="flex gap-2">
          {kind ? <input type="hidden" name="art" value={kind} /> : null}
          <label className="sr-only" htmlFor="q">
            Suchen
          </label>
          <Input
            id="q"
            name="q"
            type="search"
            defaultValue={query}
            placeholder="Nummer, Name oder E-Mail"
          />
          <Button type="submit" variant="secondary">
            Suchen
          </Button>
        </form>
        <nav aria-label="Nach Art filtern" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex gap-2">
            {KINDS.map(([value, label]) => (
              <li key={label} className="shrink-0">
                <Link
                  href={href({ art: value })}
                  aria-current={(kind ?? "") === value ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full border px-4 text-sm",
                    (kind ?? "") === value
                      ? "border-brand bg-brand-soft font-medium text-brand"
                      : "border-border bg-surface",
                  )}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {items.length === 0 ? (
          <Card className="text-center">
            <p className="text-muted">
              {query || kind
                ? "Nichts gefunden."
                : "Noch kein Archiv. Unter Einstellungen → Umzug lassen sich Aufträge und Rechnungen aus weclapp und plentyONE übernehmen."}
            </p>
          </Card>
        ) : (
          <ul className="space-y-2">
            {items.map((d) => (
              <li key={d.id}>
                <Link href={`/bestellungen/archiv/${d.id}`} className="block">
                  <Card className="space-y-1 p-4 hover:bg-surface-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="min-w-0 truncate font-medium">
                        <span className="font-mono">{d.number}</span>
                        {d.name ? ` · ${d.name}` : ""}
                      </p>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {d.kind === "credit_note" ? "−" : ""}
                        {formatPrice(d.totalGross)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                      <Badge tone={d.kind === "credit_note" ? "warning" : "neutral"}>
                        {ARCHIVE_KIND_LABELS[d.kind]}
                      </Badge>
                      <span>{formatDay(d.date)}</span>
                      {d.status ? <span>· {d.status}</span> : null}
                      <span>· {ARCHIVE_SOURCES[d.source] ?? d.source}</span>
                      {d.filePath ? <span>· PDF</span> : null}
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {pages > 1 ? (
          <nav aria-label="Seiten" className="flex items-center justify-between gap-2 text-sm">
            {page > 1 ? (
              <Link
                href={href({ seite: page - 1 })}
                className="inline-flex min-h-11 items-center font-medium text-brand"
              >
                ← Neuere
              </Link>
            ) : (
              <span />
            )}
            <span className="text-muted">
              Seite {page} von {pages} · {total} Belege
            </span>
            {page < pages ? (
              <Link
                href={href({ seite: page + 1 })}
                className="inline-flex min-h-11 items-center font-medium text-brand"
              >
                Ältere →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </div>
    </>
  );
}
