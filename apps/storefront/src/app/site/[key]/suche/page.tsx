import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  correctStorefrontSearch,
  countStorefrontProducts,
  homeSections,
  withTenant,
} from "@wawisys/db";
import { cleanSearch } from "@wawisys/db/storefront-search";
import { Listing, type ListingParams } from "@/components/listing";
import { SearchForm } from "@/components/search";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { countSearch } from "@/lib/popular";
import { shopMember } from "@/lib/portal";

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
  // Nichts gefunden: Tippfehler ausgleichen und sagen, wonach stattdessen gesucht wurde
  const member = q ? Boolean(await shopMember(front)) : false;
  const corrected = q
    ? await withTenant(db, front.shop.tenantId, async (tx) =>
        (await countStorefrontProducts(tx, { q, member })) === 0
          ? correctStorefrontSearch(tx, q, member)
          : null,
      )
    : null;
  if (q && !query.seite) await countSearch(front, corrected ?? q);
  // Kamera-Knopf (Sprint Q9): wenn ein sichtbarer Abschnitt „Suche“ ihn zeigt – Startseite oder Seite
  const camera = [
    ...homeSections(front.theme),
    ...Object.values(front.theme.templates.pages).flat(),
  ].some((s) => s.type === "search" && s.visible && s.settings.camera === true);
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-8">
        <SearchForm
          key={q}
          action={`${base}/suche`}
          q={q}
          autoFocus={!q}
          large
          placeholder="Herstellernummer, Modell oder Artikel"
          className="flex max-w-3xl"
          camera={camera}
        />
        {corrected ? (
          <p role="status" className="pt-4">
            Keine Treffer für „{q}“. Hier sind die Ergebnisse für <strong>{corrected}</strong>.
          </p>
        ) : null}
      </div>
      {q ? (
        <Listing
          front={front}
          base={base}
          path="/suche"
          title={`Suche: ${corrected ?? q}`}
          q={corrected ?? q}
          params={query}
        />
      ) : (
        <div className="mx-auto max-w-6xl px-4 pt-6">
          <h1 className="font-display text-3xl font-semibold tracking-tight">Suche</h1>
          <p className="pt-2 text-muted">
            Such nach Herstellernummer, Gerätemodell, Artikelname oder Artikelnummer. Leerzeichen
            und Bindestriche sind egal.
          </p>
        </div>
      )}
    </>
  );
}
