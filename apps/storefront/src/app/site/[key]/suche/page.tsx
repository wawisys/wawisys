import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cleanSearch } from "@wawisys/db/storefront-search";
import { Listing, type ListingParams } from "@/components/listing";
import { SearchForm } from "@/components/search";
import { getFront, shopBase } from "@/lib/front";

type SearchParams = ListingParams & { q?: string | string[] };

// Suchergebnisse gehören nicht in Suchmaschinen: beliebig viele Adressen ohne eigenen Inhalt
export const metadata: Metadata = { title: "Suche", robots: { index: false, follow: false } };

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const front = await getFront((await params).key);
  if (!front) notFound();
  const base = await shopBase();
  const query = await searchParams;
  const q = cleanSearch(query.q);
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-8">
        <SearchForm
          key={q}
          action={`${base}/suche`}
          q={q}
          autoFocus={!q}
          className="flex max-w-xl"
        />
      </div>
      {q ? (
        <Listing
          front={front}
          base={base}
          path="/suche"
          title={`Suche: ${q}`}
          q={q}
          params={query}
        />
      ) : (
        <div className="mx-auto max-w-6xl px-4 pt-6">
          <h1 className="font-display text-3xl font-semibold tracking-tight">Suche</h1>
          <p className="pt-2 text-muted">Such nach Artikelname, Kategorie oder Artikelnummer.</p>
        </div>
      )}
    </>
  );
}
