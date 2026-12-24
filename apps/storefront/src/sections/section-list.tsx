import { SECTION_TYPES, type SectionInstance, type SectionType } from "@wawisys/db/sections";
import type { Front } from "@/lib/front";
import { renderCategories, renderHero, renderLatest, renderText, renderUsps } from "./core";
import { renderAnnouncement } from "./announcement";
import { renderBoxTiles, renderProductGrid, renderShowcase } from "./products";
import {
  renderAccordion,
  renderImageText,
  renderLogos,
  renderPromo,
  renderSteps,
  renderTestimonials,
  renderWordRotator,
  renderNewsletter,
} from "./content";
import { renderReviews } from "./reviews";
import type { Renderer, SectionContext } from "./types";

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
  announcement: renderAnnouncement,
  "box-tiles": renderBoxTiles,
  "product-showcase": renderShowcase,
  promo: renderPromo,
  "word-rotator": renderWordRotator,
  newsletter: renderNewsletter,
  "image-text": renderImageText,
  accordion: renderAccordion,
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
}: {
  sections: SectionInstance[];
  front: Front;
  base: string;
  member: boolean;
}) {
  const visible = sections.filter((s) => s.visible);
  const lead = visible.find((s) => SECTION_TYPES[s.type].media)?.id;
  const nodes = await Promise.all(
    visible.map((section) =>
      render(section, { front, base, member, priority: section.id === lead }),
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
