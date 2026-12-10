import type { Metadata } from "next";
import { cache } from "react";
import { getPublishedContent, withTenant } from "@wawisys/db";
import { ContentBody } from "@/components/content-body";
import { breadcrumbs, JsonLd } from "@/components/json-ld";
import { db } from "@/lib/db";
import { alternates, getFront, shopBase, shopOrigin } from "@/lib/front";
import { shopMember } from "@/lib/portal";
import { redirectOrNotFound } from "@/lib/redirects";
import { SectionList } from "@/sections/section-list";

/* Inhaltsseite (U3), z. B. „Über uns“ unter /seite/ueber-uns; mit Vorlage eine Landingpage (W3) */

type Props = { params: Promise<{ key: string; slug: string }> };

const load = cache(async (key: string, slug: string) => {
  const front = await getFront(key);
  if (!front) return null;
  const page = await withTenant(db, front.shop.tenantId, (tx) =>
    getPublishedContent(tx, "page", decodeURIComponent(slug), front.editor),
  );
  return page ? { front, page } : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key, slug } = await params;
  const data = await load(key, slug);
  if (!data) return {};
  return {
    title: data.page.title,
    description: data.page.excerpt || undefined,
    alternates: await alternates(`/seite/${data.page.slug}`),
  };
}

export default async function ContentPage({ params }: Props) {
  const { key, slug } = await params;
  const data = await load(key, slug);
  if (!data) return redirectOrNotFound(key, `/seite/${decodeURIComponent(slug)}`);
  const base = await shopBase();
  const origin = await shopOrigin();
  const trail = (
    <JsonLd
      data={breadcrumbs([
        { name: data.front.shop.name, url: `${origin}/` },
        { name: data.page.title, url: `${origin}/seite/${data.page.slug}` },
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
        />
        {trail}
      </>
    );
  }
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight">{data.page.title}</h1>
      <ContentBody source={data.page.body} base={base} />
      {trail}
    </article>
  );
}
