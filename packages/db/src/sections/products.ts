/*
 * Abschnitte mit Artikeln (Phase W, W3): Auswahl über die Felder product(s) und category.
 */

import { THEME_LIMITS } from "../theme-limits.js";
import {
  category,
  color,
  image,
  product,
  products,
  range,
  select,
  text,
  textarea,
  toggle,
} from "./fields.js";
import { defineBlock, defineSection } from "./registry.js";

export const PRODUCT_SOURCES = {
  neu: "Neueste Artikel",
  kategorie: "Aus einer Kategorie",
  auswahl: "Eigene Auswahl",
} as const;

export const MAX_PICKED_PRODUCTS = 24;

export const PRODUCT_DISPLAYS = { raster: "Raster", slider: "Slider" } as const;

export const TILE_ASPECTS = { hochkant: "Hochkant", quadrat: "Quadrat", quer: "Quer" } as const;

export const productGridSection = defineSection({
  type: "product-grid",
  label: "Artikel-Auswahl",
  group: "produkte",
  description: "Artikel als Raster: die neuesten, aus einer Kategorie oder von Hand gewählt.",
  wide: false,
  media: true,
  settings: {
    title: text({
      label: "Überschrift",
      max: THEME_LIMITS.textTitle,
      default: "Unsere Empfehlungen",
    }),
    source: select({ label: "Welche Artikel", options: PRODUCT_SOURCES, default: "neu" }),
    category: category({ label: "Kategorie", help: "Bei „Aus einer Kategorie“" }),
    products: products({
      label: "Artikel",
      max: MAX_PICKED_PRODUCTS,
      help: "Bei „Eigene Auswahl“, in dieser Reihenfolge",
    }),
    count: range({ label: "Anzahl Artikel", min: 2, max: MAX_PICKED_PRODUCTS, default: 8 }),
    onlyInStock: toggle({
      label: "Nur lieferbare Artikel",
      default: false,
      help: "Ausverkaufte fallen weg; bei „Neueste“ und „Aus einer Kategorie“ rücken die nächsten lieferbaren nach",
    }),
    showLink: toggle({ label: "Link „Alle ansehen“", default: true }),
    display: select({
      label: "Darstellung",
      options: PRODUCT_DISPLAYS,
      default: "raster",
      help: "Slider: eine Reihe zum Wischen",
    }),
  },
});

/**
 * Boxen-Kacheln (W4): wenige Artikel groß, je mit eigenem Bild, Badge und Farbe – z. B. die
 * Boxen eines Abo-Shops. Ein Artikel, den es nicht mehr gibt, fällt still weg.
 */
export const boxTilesSection = defineSection({
  type: "box-tiles",
  label: "Boxen-Kacheln",
  group: "produkte",
  description: "Große Kacheln für einzelne Artikel mit Badge, eigenem Bild und Farbe.",
  wide: false,
  media: true,
  settings: {
    title: text({
      label: "Überschrift",
      max: THEME_LIMITS.textTitle,
      default: "Entdecke unsere Boxen",
    }),
    columns: range({ label: "Spalten (Rechner)", min: 1, max: 4, default: 3 }),
    aspect: select({ label: "Bildformat", options: TILE_ASPECTS, default: "hochkant" }),
  },
  blocks: {
    box: defineBlock({
      label: "Box",
      settings: {
        product: product({ label: "Artikel" }),
        badge: text({ label: "Badge", max: 24 }),
        title: text({ label: "Titel", max: 80, help: "Leer = Name des Artikels" }),
        image: image({ label: "Bild", help: "Leer = Bild des Artikels" }),
        background: color({ label: "Hintergrund", help: "Aus = Fläche des Themes" }),
      },
    }),
  },
  maxBlocks: 8,
  presetBlocks: [{ type: "box" }, { type: "box" }, { type: "box" }],
});

/** Artikelliste (Sprint W7): alle passenden Artikel mit Filtern darüber, z. B. für Markenseiten */
export const productListSection = defineSection({
  type: "product-list",
  label: "Artikelliste mit Filtern",
  group: "produkte",
  description:
    "Alle Artikel einer Marke oder Kategorie, darüber Filter nach Gerätemodell und Kategorie.",
  wide: false,
  media: true,
  places: ["main"],
  settings: {
    title: text({ label: "Überschrift", max: THEME_LIMITS.textTitle, default: "Alle Artikel" }),
    option: text({
      label: "Nur Artikel mit Option",
      max: 40,
      default: "Marke",
      help: "Name der Option am Artikel, z. B. „Marke“",
    }),
    optionValue: text({
      label: "Wert der Option",
      max: 60,
      help: "Z. B. „Bosch“ – leer = alle Artikel",
    }),
    category: category({ label: "Kategorie", help: "Leer = alle Kategorien" }),
    models: toggle({
      label: "Filter nach Gerätemodell",
      default: true,
      help: "Aus dem Feld „Passt zu Modellen“; mit Wert der Option nur Modelle, die damit beginnen",
    }),
    modelsLabel: text({ label: "Name des Modell-Filters", max: 30, default: "Modell" }),
    categories: toggle({ label: "Filter nach Kategorie", default: true }),
    categoriesLabel: text({ label: "Name des Kategorie-Filters", max: 30, default: "Kategorie" }),
    count: range({ label: "Artikel je Seite", min: 12, max: 96, step: 12, default: 48 }),
  },
});

/** Produkt-Showcase (W4): ein bis drei Artikel groß mit Text, abwechselnd links und rechts */
export const showcaseSection = defineSection({
  type: "product-showcase",
  label: "Produkt-Showcase",
  group: "produkte",
  description: "Einzelne Artikel groß mit Bild, Text und Knopf zum Artikel.",
  wide: false,
  media: true,
  settings: {
    title: text({ label: "Überschrift", max: THEME_LIMITS.textTitle }),
  },
  blocks: {
    item: defineBlock({
      label: "Artikel",
      settings: {
        product: product({ label: "Artikel" }),
        badge: text({ label: "Badge", max: 24 }),
        text: textarea({ label: "Text", max: 600 }),
        cta: text({ label: "Knopf", max: THEME_LIMITS.heroCta, default: "Zum Artikel" }),
        image: image({ label: "Bild", help: "Leer = Bild des Artikels" }),
      },
    }),
  },
  maxBlocks: 3,
  presetBlocks: [{ type: "item" }],
});
