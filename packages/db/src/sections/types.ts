/*
 * Alle Abschnitte, die es gibt. Neuer Abschnitt: Beschreibung anlegen, hier eintragen und in der
 * Storefront einen Renderer ergänzen (RENDERERS ist über SectionType vollständig typisiert –
 * fehlt einer, schlägt der Typcheck fehl).
 */

import { categoriesSection, heroSection, latestSection, textSection, uspsSection } from "./core.js";
import { announcementSection } from "./announcement.js";
import {
  boxTilesSection,
  productGridSection,
  productListSection,
  showcaseSection,
} from "./products.js";
import {
  accordionSection,
  imageTextSection,
  logosSection,
  promoSection,
  searchSection,
  stepsSection,
  testimonialsSection,
  wordRotatorSection,
  newsletterSection,
  contactFormSection,
  videoSection,
} from "./content.js";
import { reviewsSection } from "./reviews.js";

export const SECTION_TYPES = {
  hero: heroSection,
  usps: uspsSection,
  categories: categoriesSection,
  latest: latestSection,
  text: textSection,
  "product-grid": productGridSection,
  "product-list": productListSection,
  announcement: announcementSection,
  "box-tiles": boxTilesSection,
  "product-showcase": showcaseSection,
  promo: promoSection,
  "word-rotator": wordRotatorSection,
  "image-text": imageTextSection,
  video: videoSection,
  accordion: accordionSection,
  search: searchSection,
  steps: stepsSection,
  logos: logosSection,
  testimonials: testimonialsSection,
  newsletter: newsletterSection,
  "contact-form": contactFormSection,
  reviews: reviewsSection,
} as const;

export type SectionType = keyof typeof SECTION_TYPES;
