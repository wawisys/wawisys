import { SEO_KIND_SLUGS, type SeoCheckKey, type SeoEntry, type SeoKind } from "@wawisys/db/seo";

/* Wohin ein Befund führt: Titel und Beschreibung im SEO-Bereich, Text und Bilder am Original */

export const seoEditHref = (e: Pick<SeoEntry, "kind" | "id">) =>
  `/seo/${SEO_KIND_SLUGS[e.kind]}/${e.id}`;

export function sourceHref(e: Pick<SeoEntry, "kind" | "id">): { href: string; label: string } {
  const links: Record<SeoKind, { href: string; label: string }> = {
    home: { href: "/einstellungen/shop/seiten", label: "Im Shop-Editor bearbeiten" },
    category: { href: `/artikel/kategorien/${e.id}`, label: "Kategorie bearbeiten" },
    product: { href: `/artikel/${e.id}`, label: "Artikel bearbeiten" },
    page: { href: `/inhalte/${e.id}`, label: "Seite bearbeiten" },
    post: { href: `/inhalte/${e.id}`, label: "Beitrag bearbeiten" },
  };
  return links[e.kind];
}

/** Befunde, die sich im SEO-Bereich selbst beheben lassen (Titel und Beschreibung) */
const HERE = new Set<SeoCheckKey>([
  "titleMissing",
  "titleLong",
  "titleShort",
  "titleDuplicate",
  "titleIsH1",
  "descriptionMissing",
  "descriptionInherited",
  "descriptionLong",
  "descriptionShort",
  "descriptionDuplicate",
  "keywordMissing",
  "keywordNotInTitle",
  "keywordNotInDescription",
  "keywordDuplicate",
]);

/** Befunde zu häufigen Fragen: bei Artikeln direkt am Artikel, sonst im SEO-Bereich */
const FAQ = new Set<SeoCheckKey>([
  "faqMissing",
  "faqFew",
  "faqAnswerShort",
  "faqAnswerLong",
  "faqNoQuestion",
]);

export function fixHref(check: SeoCheckKey, e: Pick<SeoEntry, "kind" | "id">) {
  if (check === "noindex") return null;
  if (FAQ.has(check))
    return {
      href: `${e.kind === "product" ? sourceHref(e).href : seoEditHref(e)}#fragen`,
      label: "Fragen eintragen",
    };
  return HERE.has(check)
    ? { href: seoEditHref(e), label: "Titel und Beschreibung" }
    : sourceHref(e);
}
