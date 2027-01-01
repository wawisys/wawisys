import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { promotionPage, withTenant } from "@wawisys/db";
import { promotionReason, saleUntil } from "@wawisys/db/sale";
import { Listing, type ListingParams } from "@/components/listing";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { pageNumber, pageTitle } from "@/lib/paging";
import { redirectOrNotFound } from "@/lib/redirects";

/*
 * Aktionsseite einer Rabattaktion (Sprint M20): genau die Artikel, die gerade zur Aktion gehören –
 * Ziel von Banner und Angebotsmail. Nur auf Zeit, darum nicht für Suchmaschinen; nach dem Ende
 * steht hier ein Hinweis statt einer Fehlerseite (Links aus alten Mails).
 */

type Props = {
  params: Promise<{ key: string; slug: string }>;
  searchParams: Promise<ListingParams>;
};

// Einmal pro Anfrage: generateMetadata und die Seite teilen sich das Ergebnis
const load = cache(async (key: string, slug: string) => {
  const front = await getFront(key);
  if (!front) return null;
  const promotion = await withTenant(db, front.shop.tenantId, (tx) =>
    promotionPage(tx, decodeURIComponent(slug)),
  );
  return promotion ? { front, promotion } : null;
});

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { key, slug } = await params;
  const data = await load(key, slug);
  if (!data) return {};
  const { promotion } = data;
  return {
    title: promotion.active
      ? pageTitle(
          `${promotion.percent} % auf ${promotion.title}`,
          pageNumber((await searchParams).seite),
        )
      : "Aktion beendet",
    robots: { index: false, follow: true },
  };
}

export default async function PromotionRoute({ params, searchParams }: Props) {
  const { key, slug } = await params;
  const data = await load(key, slug);
  if (!data) return redirectOrNotFound(key, `/aktion/${decodeURIComponent(slug)}`);
  const { front, promotion } = data;
  const base = await shopBase();
  if (!promotion.active)
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-16 text-center" data-aktion-beendet="">
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          Diese Aktion ist beendet
        </h1>
        <p className="text-muted">Es gelten wieder die normalen Preise.</p>
        <Link
          href={`${base}/alle`}
          className="shop-button inline-flex min-h-12 items-center rounded-button bg-brand px-6 font-medium text-brand-contrast"
        >
          Alle Artikel ansehen
        </Link>
      </div>
    );
  return (
    <Listing
      front={front}
      base={base}
      path={`/aktion/${promotion.slug}`}
      title={`${promotion.percent} % auf ${promotion.title}`}
      promotionId={promotion.id}
      intro={`${promotionReason(promotion.percent)}. ${saleUntil(promotion.endsOn)}.`}
      params={await searchParams}
    />
  );
}
