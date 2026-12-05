import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Listing, type ListingParams } from "@/components/listing";
import { alternates, getFront, shopBase } from "@/lib/front";

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Alle Artikel", alternates: await alternates("/alle") };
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
      title="Alle Artikel"
      params={await searchParams}
    />
  );
}
