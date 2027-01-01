import type { Metadata } from "next";
import Link from "next/link";
import { ImageIcon, Plus, Search } from "lucide-react";
import { formatPrice, listCategories, listProducts, withTenant } from "@wawisys/db";
import { pickWidth } from "@wawisys/media/srcset";
import { Badge, buttonClass, Card, Input } from "@wawisys/ui";
import { BulkBar, BulkCheckbox } from "@/components/bulk-bar";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { bulkProductsAction } from "./actions";

export const metadata: Metadata = { title: "Artikel" };

type Search = { q?: string; status?: string; kategorie?: string; sortierung?: string };

/** Kleines Titelbild; ohne Bild ein neutrales Feld, damit die Zeilen bündig bleiben. */
function Thumb({ image }: { image: { basePath: string; widths: number[] } | null }) {
  if (!image) {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-surface-2 text-muted">
        <ImageIcon aria-hidden className="size-4" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- eigene Bildgrößen aus @wawisys/media
    <img
      src={`/media/${image.basePath}-${pickWidth(image, 80)}.webp`}
      alt=""
      loading="lazy"
      className="size-10 shrink-0 rounded-control bg-surface-2 object-cover"
    />
  );
}

function priceRange(min: number | null, max: number | null): string {
  if (min === null || max === null) return "–";
  return min === max ? formatPrice(min) : `${formatPrice(min)} – ${formatPrice(max)}`;
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const context = await requirePermission("products:read");
  const { tenant } = context;
  const mayWrite = allowed(context, "products:write");
  const maySale = allowed(context, "automations:write");
  const params = await searchParams;
  const status =
    params.status === "aktiv" ? "active" : params.status === "inaktiv" ? "inactive" : undefined;
  const { products, categories } = await withTenant(db, tenant.tenantId, async (tx) => ({
    products: await listProducts(tx, {
      q: params.q,
      status,
      categoryId: params.kategorie || undefined,
      sort: params.sortierung === "gemerkt" ? "saved" : undefined,
    }),
    categories: await listCategories(tx),
  }));
  const filtered = Boolean(params.q || params.status || params.kategorie);
  const FORM = "artikel-sammel";
  const scope = filtered ? "alle Treffer dieses Filters" : "alle Artikel";

  return (
    <>
      <SectionTabs section="artikel" current="artikel" />
      <PageHeader title="Artikel">
        <div className="flex flex-wrap gap-2">
          <Link href="/lager" className={buttonClass("primary")}>
            Lager
          </Link>
          {mayWrite ? (
            <>
              <Link href="/artikel/import" className={buttonClass("primary")}>
                Import
              </Link>
              <Link href="/artikel/kategorien" className={buttonClass("primary")}>
                Kategorien
              </Link>
              <Link href="/artikel/neu" className={buttonClass("primary")}>
                <Plus aria-hidden className="size-4" />
                Neuer Artikel
              </Link>
            </>
          ) : null}
        </div>
      </PageHeader>

      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_10rem_12rem_12rem_auto]" role="search">
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          />
          <Input
            name="q"
            type="search"
            defaultValue={params.q}
            placeholder="Titel, SKU oder EAN"
            aria-label="Artikel suchen"
            className="pl-9"
          />
        </div>
        <select
          name="status"
          defaultValue={params.status ?? ""}
          aria-label="Status"
          className="min-h-11 rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
        >
          <option value="">Alle</option>
          <option value="aktiv">Aktiv</option>
          <option value="inaktiv">Inaktiv</option>
        </select>
        <select
          name="kategorie"
          defaultValue={params.kategorie ?? ""}
          aria-label="Kategorie"
          className="min-h-11 rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
        >
          <option value="">Alle Kategorien</option>
          <option value="none">Ohne Kategorie</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          name="sortierung"
          defaultValue={params.sortierung ?? ""}
          aria-label="Sortierung"
          className="min-h-11 rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
        >
          <option value="">Zuletzt geändert</option>
          <option value="gemerkt">Am häufigsten gemerkt</option>
        </select>
        <button type="submit" className={buttonClass("primary")}>
          Filtern
        </button>
      </form>

      {products.length === 0 ? (
        <Card className="text-center">
          <p className="text-muted">
            {filtered ? "Keine Artikel für diese Suche." : "Noch keine Artikel."}
          </p>
          {filtered || !mayWrite ? null : (
            <Link href="/artikel/neu" className={buttonClass("primary", "mt-4")}>
              Ersten Artikel anlegen
            </Link>
          )}
        </Card>
      ) : (
        <>
          {mayWrite ? (
            <div className="mb-4">
              <BulkBar
                formId={FORM}
                action={bulkProductsAction}
                hidden={{
                  q: params.q ?? "",
                  status: params.status ?? "",
                  kategorie: params.kategorie ?? "",
                }}
                selectAll={[{ label: "Alle auf dieser Seite" }]}
                actions={[
                  // Rabattaktion (Sprint M20): weiter zum Formular im KI Automat
                  ...(maySale ? [{ intent: "sale", label: "Befristeter Rabatt" }] : []),
                  {
                    intent: "activate",
                    label: "Aktivieren",
                    variant: "primary",
                    confirm: "{n} Artikel aktivieren? Sie sind dann im Shop sichtbar.",
                  },
                  {
                    intent: "deactivate",
                    label: "Deaktivieren",
                    variant: "secondary",
                    confirm: "{n} Artikel deaktivieren? Sie verschwinden aus dem Shop.",
                  },
                  {
                    intent: "activate-all",
                    label: filtered ? "Alle Treffer aktivieren" : "Alle aktivieren",
                    withoutSelection: true,
                    confirm: `Wirklich ${scope} aktivieren – auch die, die hier nicht angezeigt werden? Sie sind dann im Shop sichtbar.`,
                  },
                  {
                    intent: "deactivate-all",
                    label: filtered ? "Alle Treffer deaktivieren" : "Alle deaktivieren",
                    variant: "secondary",
                    withoutSelection: true,
                    confirm: `Wirklich ${scope} deaktivieren – auch die, die hier nicht angezeigt werden? Sie verschwinden aus dem Shop.`,
                  },
                ]}
              />
            </div>
          ) : null}
          {/* Handy: Karten */}
          <ul className="space-y-2 md:hidden">
            {products.map((p) => (
              <li key={p.id} className="flex items-start gap-1">
                {mayWrite ? (
                  <BulkCheckbox formId={FORM} value={p.id} label={`${p.title} auswählen`} />
                ) : null}
                <Link href={`/artikel/${p.id}`} className="block min-w-0 flex-1">
                  <Card className="space-y-1 p-4">
                    <div className="flex items-start gap-3">
                      <Thumb image={p.coverImage} />
                      <p className="flex-1 font-medium">{p.title}</p>
                      {p.isSet ? (
                        <Badge>Set</Badge>
                      ) : p.assembled ? (
                        <Badge>Vorproduziert</Badge>
                      ) : null}
                      {p.active ? null : <Badge>inaktiv</Badge>}
                    </div>
                    <p className="font-mono text-sm">{priceRange(p.minPrice, p.maxPrice)}</p>
                    <p className="text-sm text-muted">
                      <span className="font-mono">{p.firstSku}</span>
                      {p.variantCount > 1 ? ` · ${p.variantCount} Varianten` : ""}
                      {p.categoryName ? ` · ${p.categoryName}` : ""}
                      {p.saved > 0 ? ` · ${p.saved}× gemerkt` : ""}
                      {p.waiting > 0 ? ` · ${p.waiting} warten auf Ware` : ""}
                    </p>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>

          {/* Desktop: Tabelle */}
          <Card className="hidden overflow-hidden p-0 md:block md:p-0">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-muted">
                <tr>
                  {mayWrite ? (
                    <th className="w-12 pl-2">
                      <span className="sr-only">Auswahl</span>
                    </th>
                  ) : null}
                  <th className="px-4 py-2 font-medium">Artikel</th>
                  <th className="px-4 py-2 font-medium">SKU</th>
                  <th className="px-4 py-2 font-medium">Kategorie</th>
                  <th className="px-4 py-2 text-right font-medium">Varianten</th>
                  <th className="px-4 py-2 text-right font-medium">Preis</th>
                  <th className="px-4 py-2 text-right font-medium">
                    <span title="So oft im Shop auf die Merkliste gesetzt">Gemerkt</span>
                  </th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-surface-2">
                    {mayWrite ? (
                      <td className="pl-2">
                        <BulkCheckbox formId={FORM} value={p.id} label={`${p.title} auswählen`} />
                      </td>
                    ) : null}
                    <td className="px-4 py-3">
                      <Link
                        href={`/artikel/${p.id}`}
                        className="flex items-center gap-3 font-medium hover:underline"
                      >
                        <Thumb image={p.coverImage} />
                        {p.title}
                        {p.isSet ? (
                          <Badge>Set</Badge>
                        ) : p.assembled ? (
                          <Badge>Vorproduziert</Badge>
                        ) : null}
                        {p.waiting > 0 ? (
                          <Badge tone="warning">{p.waiting} warten auf Ware</Badge>
                        ) : null}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-mono">{p.firstSku}</td>
                    <td className="px-4 py-3 text-muted">{p.categoryName ?? "–"}</td>
                    <td className="px-4 py-3 text-right font-mono">{p.variantCount}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      {priceRange(p.minPrice, p.maxPrice)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {p.saved > 0 ? p.saved : <span className="text-muted">–</span>}
                    </td>
                    <td className="px-4 py-3">
                      {p.active ? <Badge tone="brand">aktiv</Badge> : <Badge>inaktiv</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </>
  );
}
