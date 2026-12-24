/*
 * Abschnitt „Bewertungen“ (Sprint R5): echte, veröffentlichte Produktbewertungen als Karussell
 * oder Raster – anders als „Kundenstimmen“, deren Zitate der Händler selbst einträgt. Daneben
 * stehen immer Durchschnitt und Anzahl aller Bewertungen, damit eine Auswahl der guten nicht
 * als Gesamtbild durchgeht (UWG § 5b).
 */

import { THEME_LIMITS } from "../theme-limits.js";
import { range, select, text, toggle } from "./fields.js";
import { defineSection } from "./registry.js";

export const REVIEW_DISPLAYS = { karussell: "Karussell", raster: "Raster" } as const;

export const REVIEW_MIN_STARS = {
  "4": "Ab 4 Sternen",
  "5": "Nur 5 Sterne",
  "1": "Alle Sterne",
} as const;

export const MAX_SHOWN_REVIEWS = 12;

export const reviewsSection = defineSection({
  type: "reviews",
  label: "Bewertungen",
  group: "vertrauen",
  description:
    "Echte Bewertungen aus dem Shop mit Sternen, als Karussell oder Raster – mit Durchschnitt aller Bewertungen.",
  wide: false,
  media: false,
  settings: {
    title: text({
      label: "Überschrift",
      max: THEME_LIMITS.textTitle,
      default: "Das sagen unsere Kunden",
    }),
    display: select({ label: "Darstellung", options: REVIEW_DISPLAYS, default: "karussell" }),
    minStars: select({
      label: "Welche Bewertungen",
      options: REVIEW_MIN_STARS,
      default: "4",
      help: "Die neuesten mit Text; die Auswahl steht dabei, Durchschnitt und Anzahl zählen alle",
    }),
    count: range({ label: "Anzahl", min: 3, max: MAX_SHOWN_REVIEWS, default: 6 }),
    photosOnly: toggle({ label: "Nur mit Kundenfoto" }),
    summary: toggle({ label: "Durchschnitt und Anzahl zeigen", default: true }),
  },
});
