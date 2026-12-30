import type { Metadata } from "next";
import { cache } from "react";
import { getPublishedContent, withTenant } from "@wawisys/db";
import { contentPath } from "@wawisys/db/content";
import { ContentBody } from "@/components/content-body";
import { breadcrumbs, JsonLd } from "@/components/json-ld";
import { db } from "@/lib/db";
import { alternates, getFront, shopBase, shopOrigin } from "@/lib/front";
import { shopMember } from "@/lib/portal";
import { SectionList } from "@/sections/section-list";
import type { ListingPage } from "@/sections/types";
import { seoMetadata } from "@/lib/seo";
import { SeoFaq } from "@/components/seo-faq";

/*
 * Inhaltsseite (U3) und Landingpage (W3). Sie liegt direkt hinter der Domain (/ueber-uns, Route
 * [...pfad]); nur Namen, die der Shop selbst braucht, unter /seite/<slug> (contentPath).
 */

export const loadContentPage = cache(async (key: string, slug: string) => {
  const front = await getFront(key);
  if (!front) return null;
  const page = await withTenant(db, front.shop.tenantId, (tx) =>
    getPublishedContent(tx, "page", decodeURIComponent(slug), front.editor || front.drafts),
  );
  return page ? { front, page } : null;
});

type Loaded = NonNullable<Awaited<ReturnType<typeof loadContentPage>>>;

export async function contentPageMetadata({ page }: Loaded): Promise<Metadata> {
  return {
    ...seoMetadata(page, { title: page.title, description: page.excerpt }),
    alternates: await alternates(contentPath("page", page.slug)),
  };
}

export async function ContentPageView({
  data,
  params = {},
}: {
  data: Loaded;
  /** Suchparameter für Filter und Blättern in Abschnitten */
  params?: ListingPage["params"];
}) {
  const base = await shopBase();
  const origin = await shopOrigin();
  const trail = (
    <JsonLd
      data={breadcrumbs([
        { name: data.front.shop.name, url: `${origin}/` },
        { name: data.page.title, url: `${origin}${contentPath("page", data.page.slug)}` },
      ])}
    />
  );
  // Landingpage (Phase W): Seite mit eigener Vorlage zeigt Abschnitte statt Text
  const sections = data.front.theme.templates.pages[data.page.id];
  if (sections) {
    return (
      <>
        <h1 className="sr-only">{data.page.title}</h1>
        <SectionList
          sections={sections}
          front={data.front}
          base={base}
          member={Boolean(await shopMember(data.front))}
          listing={{ path: `${base}${contentPath("page", data.page.slug)}`, params }}
        />
        <SeoFaq faq={data.page.seoFaq} className="px-4 py-10" />
        {trail}
      </>
    );
  }
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight">{data.page.title}</h1>
      <ContentBody source={data.page.body} base={base} />
      <SeoFaq faq={data.page.seoFaq} className="pt-4" />
      {trail}
    </article>
  );
}
