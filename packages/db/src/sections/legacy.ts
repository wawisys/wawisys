/*
 * Übergang Phase G → W: Solange ein Shop keine gespeicherte Vorlage hat, wird die Startseite aus
 * den bisherigen Feldern (Abschnittsliste, Banner-Texte, Vorteile, Textblock) abgeleitet. Die IDs
 * sind fest („hero“ …), damit der Editor beim ersten Speichern dieselben Abschnitte übernimmt.
 */

import type { ShopTheme } from "../theme.js";
import type { SectionInstance } from "./template.js";

export function legacyHome(theme: ShopTheme): SectionInstance[] {
  return theme.sections.map(({ id, visible }): SectionInstance => {
    const base = { id, visible, blocks: [] };
    switch (id) {
      case "hero":
        return {
          ...base,
          type: "hero",
          settings: {
            title: theme.heroTitle,
            text: theme.heroText,
            badge: "",
            cta: theme.heroCta,
            ctaLink: "",
            image: theme.heroImage,
          },
        };
      case "usps":
        return {
          ...base,
          type: "usps",
          settings: {},
          blocks: theme.usps.map((usp, i) => ({
            id: `usp-${i + 1}`,
            type: "usp",
            visible: true,
            settings: { text: usp },
          })),
        };
      case "categories":
        return { ...base, type: "categories", settings: { title: "Kategorien" } };
      case "latest":
        return { ...base, type: "latest", settings: { title: "Neu eingetroffen", count: 8 } };
      case "text":
        return {
          ...base,
          type: "text",
          settings: { title: theme.textBlock.title, text: theme.textBlock.text },
        };
    }
  });
}
