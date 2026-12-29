import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Listing, type ListingParams } from "@/components/listing";
import { pageHref, pageNumber, pageTitle } from "@/lib/paging";
import { alternates, getFront, shopBase } from "@/lib/front";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<ListingParams>;
}): Promise<Metadata> {
  const page = pageNumber((await searchParams).seite);
  return {
    title: pageTitle("Alle Artikel", page),
    alternates: await alternates(pageHref("/alle", {}, page)),
  };
}

export default async function AllProducts({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<ListingParams>;
}) {
  const front = await getFront((await params).key);
  if (!front) notFound();
  return (
    <Listing
      front={front}
      base={await shopBase()}
      path="/alle"
      title="Alle Artikel"
      params={await searchParams}
    />
  );
}
