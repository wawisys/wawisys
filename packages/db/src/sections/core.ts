/*
 * Die Abschnitte der Startseite aus Phase G als Registry-Einträge (Sprint W1). Sie sehen aus wie
 * bisher; Unterschied: Jeder kann mehrfach vorkommen und hat eigene Einstellungen.
 */

import { THEME_LIMITS } from "../theme-limits.js";
import { image, link, range, richtext, text, textarea } from "./fields.js";
import { defineBlock, defineSection } from "./registry.js";

export const heroSection = defineSection({
  type: "hero",
  label: "Banner",
  group: "banner",
  description: "Großes Bild oder Farbfläche mit Überschrift, Text und Knopf.",
  wide: true,
  media: true,
  places: ["main"],
  settings: {
    title: text({
      label: "Überschrift",
      max: THEME_LIMITS.heroTitle,
      help: "Leer = Name des Shops",
    }),
    text: textarea({ label: "Text", max: THEME_LIMITS.heroText }),
    badge: text({ label: "Badge", max: 24, help: "Runder Aufkleber, z. B. „Neu“" }),
    cta: text({ label: "Knopf", max: THEME_LIMITS.heroCta, default: "Jetzt entdecken" }),
    ctaLink: link({ label: "Ziel des Knopfs", help: "Leer = alle Artikel" }),
    image: image({ label: "Bild" }),
  },
});

export const uspsSection = defineSection({
  type: "usps",
  label: "Vorteile-Leiste",
  group: "vertrauen",
  description: "Schmale Leiste mit kurzen Vorteilen wie „Versand in 1–2 Tagen“.",
  wide: true,
  media: false,
  places: ["main", "header", "footer"],
  settings: {},
  blocks: {
    usp: defineBlock({
      label: "Vorteil",
      settings: { text: text({ label: "Text", max: THEME_LIMITS.usp }) },
    }),
  },
  maxBlocks: 6,
  presetBlocks: [{ type: "usp" }, { type: "usp" }, { type: "usp" }],
});

export const categoriesSection = defineSection({
  type: "categories",
  label: "Kategorien",
  group: "produkte",
  description: "Kacheln der Kategorien mit Titelbild.",
  wide: false,
  media: true,
  settings: {
    title: text({ label: "Überschrift", max: THEME_LIMITS.textTitle, default: "Kategorien" }),
  },
});

export const latestSection = defineSection({
  type: "latest",
  label: "Neuheiten",
  group: "produkte",
  description: "Die neuesten Artikel als Raster.",
  wide: false,
  media: true,
  settings: {
    title: text({
      label: "Überschrift",
      max: THEME_LIMITS.textTitle,
      default: "Neu eingetroffen",
    }),
    count: range({ label: "Anzahl Artikel", min: 2, max: 24, default: 8 }),
  },
});

/** Textblock: länger als der alte Textblock (600), seit er Absätze und Listen kann */
export const TEXT_SECTION_MAX = 5000;

export const textSection = defineSection({
  type: "text",
  label: "Textblock",
  group: "inhalt",
  description:
    "Überschrift und Text mit Zwischenüberschriften, Listen, fett und Links (kein HTML).",
  wide: false,
  media: false,
  settings: {
    title: text({ label: "Überschrift", max: THEME_LIMITS.textTitle }),
    text: richtext({
      label: "Text",
      max: TEXT_SECTION_MAX,
      help: "**fett**, [Linktext](/ueber-uns), „- “ für Listen, „## “ für Zwischenüberschriften",
    }),
  },
});
