import type { Metadata } from "next";
import { cache } from "react";
import { autoDescription, getStorefrontCategory, plainText, withTenant } from "@wawisys/db";
import { breadcrumbs, JsonLd } from "@/components/json-ld";
import { Listing, type ListingParams } from "@/components/listing";
import { MembersOnly } from "@/components/members-only";
import { db } from "@/lib/db";
import { redirectOrNotFound } from "@/lib/redirects";
import { alternates, getFront, shopBase, shopOrigin } from "@/lib/front";
import { pageHref, pageNumber, pageTitle } from "@/lib/paging";
import { memberSession, shopMember } from "@/lib/portal";
import { SectionList } from "@/sections/section-list";
import { seoMetadata } from "@/lib/seo";
import { SeoFaq } from "@/components/seo-faq";
import { ContentBody } from "@/components/content-body";

type Props = {
  params: Promise<{ key: string; slug: string }>;
  searchParams: Promise<ListingParams>;
};

// Einmal pro Anfrage: generateMetadata und die Seite teilen sich das Ergebnis
const loadBySlug = cache(async (key: string, slug: string) => {
  const front = await getFront(key);
  if (!front) return null;
  const category = await withTenant(db, front.shop.tenantId, (tx) =>
    getStorefrontCategory(tx, decodeURIComponent(slug)),
  );
  return category ? { front, category } : null;
});

async function load(params: Props["params"]) {
  const { key, slug } = await params;
  return loadBySlug(key, slug);
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const data = await load(params);
  const page = pageNumber((await searchParams).seite);
  return data
    ? {
        // Eigener Titel nur auf der ersten Seite; Seite 2 … behält „Name – Seite n“
        ...(page > 1
          ? { title: pageTitle(data.category.name, page) }
          : seoMetadata(data.category, {
              title: data.category.name,
              // Ohne eigene Meta-Beschreibung: Einleitung bzw. Anfang des Kategorietexts (Q11)
              description:
                autoDescription(data.category.intro || plainText(data.category.description, 400)) ||
                undefined,
            })),
        alternates: await alternates(pageHref(`/kategorie/${data.category.slug}`, {}, page)),
        // Nur für Mitglieder (S8): nicht in Suchmaschinen
        ...(data.category.membersOnly ? { robots: { index: false, follow: false } } : {}),
      }
    : {};
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const data = await load(params);
  if (!data) {
    const { key, slug } = await params;
    return redirectOrNotFound(key, `/kategorie/${decodeURIComponent(slug)}`);
  }
  const origin = await shopOrigin();
  const base = await shopBase();
  if (data.category.membersOnly) {
    const session = await memberSession(data.front);
    if (!session?.membership)
      return (
        <MembersOnly
          base={base}
          path={`/kategorie/${data.category.slug}`}
          title={data.category.name}
          signedIn={Boolean(session)}
        />
      );
  }
  // Kategorietext (Sprint Q11): Listing zeigt ihn nur auf Seite 1 – sonst stünde derselbe Text
  // mehrfach bei Google
  const description = data.category.description.trim();
  return (
    <>
      <Listing
        front={data.front}
        base={base}
        path={`/kategorie/${data.category.slug}`}
        title={data.category.name}
        categoryId={data.category.id}
        intro={data.category.intro}
        text={description ? <ContentBody source={description} base={base} /> : undefined}
        params={await searchParams}
      />
      {/* Abschnitte unter jeder Kategorieseite (Phase W) */}
      <SectionList
        sections={data.front.theme.templates.category}
        front={data.front}
        base={base}
        member={Boolean(await shopMember(data.front))}
      />
      <SeoFaq faq={data.category.seoFaq} className="px-4 py-10" />
      <JsonLd
        data={breadcrumbs([
          { name: data.front.shop.name, url: `${origin}/` },
          { name: data.category.name, url: `${origin}/kategorie/${data.category.slug}` },
        ])}
      />
    </>
  );
}
