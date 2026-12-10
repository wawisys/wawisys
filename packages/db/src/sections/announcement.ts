/*
 * Laufband (Phase W, W3): kurze Hinweise über der Kopfzeile, auf Wunsch laufend. Für alle Händler;
 * Vorbild ist eine „Marquee“-Leiste. Die Schriftfarbe wählt der Shop selbst
 * passend zum Hintergrund (readableOn) – so bleibt es lesbar.
 */

import { color, link, text, toggle } from "./fields.js";
import { defineBlock, defineSection } from "./registry.js";

export const ANNOUNCEMENT_TEXT_MAX = 80;

export const announcementSection = defineSection({
  type: "announcement",
  label: "Laufband",
  group: "vertrauen",
  description: "Schmale Leiste mit kurzen Hinweisen, stehend oder laufend.",
  wide: true,
  media: false,
  places: ["header", "main", "footer"],
  settings: {
    moving: toggle({
      label: "Laufend",
      default: true,
      help: "Steht still, wenn Besucher weniger Bewegung eingestellt haben",
    }),
    background: color({ label: "Hintergrund", help: "Aus = Hauptfarbe" }),
  },
  blocks: {
    message: defineBlock({
      label: "Hinweis",
      settings: {
        text: text({ label: "Text", max: ANNOUNCEMENT_TEXT_MAX }),
        link: link({ label: "Link" }),
      },
    }),
  },
  maxBlocks: 8,
  presetBlocks: [
    { type: "message", settings: { text: "Kostenloser Versand ab 30 €" } },
    { type: "message", settings: { text: "Jeden Monat neu" } },
  ],
});
