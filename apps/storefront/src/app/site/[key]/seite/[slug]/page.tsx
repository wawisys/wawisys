import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { contentPath } from "@wawisys/db/content";
import { ContentPageView, contentPageMetadata, loadContentPage } from "@/components/content-page";
import { shopBase } from "@/lib/front";
import { redirectOrNotFound } from "@/lib/redirects";

/*
 * Frühere Adresse der Inhaltsseiten. Seiten liegen jetzt direkt hinter der Domain; hier bleiben
 * nur die, deren Name der Shop selbst braucht (z. B. /seite/kasse). Alles andere leitet dauerhaft
 * weiter – mit Suchparametern, damit der Seiten-Editor (?wws_editor=…) mitkommt.
 */

type Props = {
  params: Promise<{ key: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key, slug } = await params;
  const data = await loadContentPage(key, slug);
  return data ? contentPageMetadata(data) : {};
}

export default async function LegacyContentPage({ params, searchParams }: Props) {
  const { key, slug } = await params;
  const data = await loadContentPage(key, slug);
  if (!data) return redirectOrNotFound(key, `/seite/${decodeURIComponent(slug)}`);
  const path = contentPath("page", data.page.slug);
  if (path !== `/seite/${data.page.slug}`) {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(await searchParams))
      for (const v of [value ?? []].flat()) query.append(name, v);
    const search = query.size > 0 ? `?${query}` : "";
    permanentRedirect(`${await shopBase()}${path}${search}`);
  }
  return <ContentPageView data={data} />;
}
