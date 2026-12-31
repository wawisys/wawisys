import type { ReactNode } from "react";
import { SECTION_TYPES, type SectionInstance, type SectionType } from "@wawisys/db/sections";
import type { Front } from "@/lib/front";
import { renderCategories, renderHero, renderLatest, renderText, renderUsps } from "./core";
import { renderAnnouncement } from "./announcement";
import { renderProductList } from "./product-list";
import { renderBoxTiles, renderProductGrid, renderShowcase } from "./products";
import {
  renderAccordion,
  renderImageText,
  renderVideo,
  renderLogos,
  renderPromo,
  renderSearch,
  renderSteps,
  renderTestimonials,
  renderWordRotator,
  renderNewsletter,
  renderContactForm,
} from "./content";
import { renderReviews } from "./reviews";
import type { ListingPage, Renderer, SectionContext } from "./types";

/**
 * Zu jedem Abschnitt der Registry genau ein Renderer – über SectionType vollständig typisiert:
 * Fehlt einer oder ist einer zu viel, schlägt der Typcheck fehl.
 */
const RENDERERS: { [K in SectionType]: Renderer<K> } = {
  hero: renderHero,
  usps: renderUsps,
  categories: renderCategories,
  latest: renderLatest,
  text: renderText,
  "product-grid": renderProductGrid,
  "product-list": renderProductList,
  announcement: renderAnnouncement,
  "box-tiles": renderBoxTiles,
  "product-showcase": renderShowcase,
  promo: renderPromo,
  "word-rotator": renderWordRotator,
  newsletter: renderNewsletter,
  "contact-form": renderContactForm,
  "image-text": renderImageText,
  video: renderVideo,
  accordion: renderAccordion,
  search: renderSearch,
  steps: renderSteps,
  logos: renderLogos,
  testimonials: renderTestimonials,
  reviews: renderReviews,
};

const render = (section: SectionInstance, ctx: SectionContext) =>
  (RENDERERS[section.type] as Renderer<SectionType>)(section, ctx);

/**
 * Eine Vorlage rendern (Phase W): unsichtbare und leere Abschnitte fallen weg, der erste Abschnitt
 * mit Bildern lädt sie sofort, Abstände aus „Abstände“ (--shop-gap). data-section verbindet den
 * Abschnitt mit dem Editor.
 */
export async function SectionList({
  sections,
  front,
  base,
  member,
  leadBanner,
  listing,
}: {
  sections: SectionInstance[];
  front: Front;
  base: string;
  member: boolean;
  /**
   * Angebotsbanner des KI Automat (Sprint 4): ersetzt den ersten Banner-Abschnitt; gibt es keinen,
   * steht es ganz oben. Die Vorlage selbst bleibt unverändert.
   */
  leadBanner?: ReactNode;
  /** Für Abschnitte mit Filtern (Artikelliste) */
  listing?: ListingPage;
}) {
  let visible = sections.filter((s) => s.visible);
  if (leadBanner && !visible.some((s) => s.type === "hero"))
    visible = [
      { id: "angebot", type: "hero", visible: true, settings: {}, blocks: [] },
      ...visible,
    ];
  const replaced = leadBanner ? visible.find((s) => s.type === "hero")?.id : undefined;
  const lead = visible.find((s) => SECTION_TYPES[s.type].media)?.id;
  const nodes = await Promise.all(
    visible.map((section) =>
      section.id === replaced
        ? leadBanner
        : render(section, { front, base, member, priority: section.id === lead, listing }),
    ),
  );
  const blocks = visible
    .map((section, i) => ({ section, node: nodes[i], wide: SECTION_TYPES[section.type].wide }))
    .filter((b) => b.node !== null && b.node !== undefined);

  return blocks.map(({ section, node, wide }, i) => {
    // Kein Abstand zwischen zwei breiten Abschnitten (Banner + Vorteile-Leiste gehören zusammen);
    // ein schmaler Abschnitt ganz oben bekommt etwas weniger
    const marginTop =
      i === 0
        ? wide
          ? undefined
          : "calc(var(--shop-gap) * 0.7)"
        : wide && blocks[i - 1]?.wide
          ? undefined
          : "var(--shop-gap)";
    return (
      <div
        key={section.id}
        data-section={section.id}
        className={wide ? undefined : "mx-auto max-w-6xl px-4"}
        style={marginTop ? { marginTop } : undefined}
      >
        {node}
      </div>
    );
  });
}
