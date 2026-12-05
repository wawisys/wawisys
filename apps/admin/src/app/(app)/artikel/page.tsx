import type { Metadata } from "next";
import Link from "next/link";
import { ImageIcon, Plus, Search } from "lucide-react";
import { formatPrice, listCategories, listProducts, withTenant } from "@wawisys/db";
import { pickWidth } from "@wawisys/media/srcset";
import { Badge, buttonClass, Card, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Artikel" };

type Search = { q?: string; status?: string; kategorie?: string };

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
  const params = await searchParams;
  const status =
    params.status === "aktiv" ? "active" : params.status === "inaktiv" ? "inactive" : undefined;
  const { products, categories } = await withTenant(db, tenant.tenantId, async (tx) => ({
    products: await listProducts(tx, {
      q: params.q,
      status,
      categoryId: params.kategorie || undefined,
    }),
    categories: await listCategories(tx),
  }));
  const filtered = Boolean(params.q || params.status || params.kategorie);

  return (
    <>
      <SectionTabs section="artikel" current="artikel" />
      <PageHeader title="Artikel">
        <div className="flex gap-2">
          <Link href="/lager" className={buttonClass("secondary")}>
            Lager
          </Link>
          {mayWrite ? (
            <>
              <Link href="/artikel/import" className={buttonClass("secondary")}>
                Import
              </Link>
              <Link href="/artikel/kategorien" className={buttonClass("secondary")}>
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

      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_10rem_12rem_auto]" role="search">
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
        <button type="submit" className={buttonClass("secondary")}>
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
          {/* Handy: Karten */}
          <ul className="space-y-2 md:hidden">
            {products.map((p) => (
              <li key={p.id}>
                <Link href={`/artikel/${p.id}`} className="block">
                  <Card className="space-y-1 p-4">
                    <div className="flex items-start gap-3">
                      <Thumb image={p.coverImage} />
                      <p className="flex-1 font-medium">{p.title}</p>
                      {p.active ? null : <Badge>inaktiv</Badge>}
                    </div>
                    <p className="font-mono text-sm">{priceRange(p.minPrice, p.maxPrice)}</p>
                    <p className="text-sm text-muted">
                      <span className="font-mono">{p.firstSku}</span>
                      {p.variantCount > 1 ? ` · ${p.variantCount} Varianten` : ""}
                      {p.categoryName ? ` · ${p.categoryName}` : ""}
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
                  <th className="px-4 py-2 font-medium">Artikel</th>
                  <th className="px-4 py-2 font-medium">SKU</th>
                  <th className="px-4 py-2 font-medium">Kategorie</th>
                  <th className="px-4 py-2 text-right font-medium">Varianten</th>
                  <th className="px-4 py-2 text-right font-medium">Preis</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-surface-2">
                    <td className="px-4 py-3">
                      <Link
                        href={`/artikel/${p.id}`}
                        className="flex items-center gap-3 font-medium hover:underline"
                      >
                        <Thumb image={p.coverImage} />
                        {p.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-mono">{p.firstSku}</td>
                    <td className="px-4 py-3 text-muted">{p.categoryName ?? "–"}</td>
                    <td className="px-4 py-3 text-right font-mono">{p.variantCount}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      {priceRange(p.minPrice, p.maxPrice)}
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
