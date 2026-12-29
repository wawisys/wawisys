import type { Metadata } from "next";

/*
 * SEO-Bereich: eigener Titel steht so im Browser und in Google (ohne „· Shop“), eigene
 * Beschreibung ersetzt die automatische. Leer = wie bisher.
 */
export function seoMetadata(
  own: { seoTitle: string; seoDescription: string },
  fallback: { title: string; description?: string | undefined },
): Pick<Metadata, "title" | "description"> {
  const title = own.seoTitle.trim();
  const description = own.seoDescription.trim() || fallback.description || undefined;
  return {
    title: title ? { absolute: title } : fallback.title,
    ...(description ? { description } : {}),
  };
}
