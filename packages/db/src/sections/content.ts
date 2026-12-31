/*
 * Abschnitte der ersten Liste, allgemein benannt (Phase W, W4; Liste in
 * SEITEN-BAUKASTEN.md). Für alle Händler: Sie lesen nur Design-Tokens, Farben nur als Einstellung.
 * Die genaue Optik kommt mit der Figma-Datei; Einstellungen und Blöcke stehen schon.
 */

import { THEME_LIMITS } from "../theme-limits.js";
import { color, image, link, richtext, select, text, textarea, toggle } from "./fields.js";
import { defineBlock, defineSection } from "./registry.js";

const title = (fallback = "") =>
  text({ label: "Überschrift", max: THEME_LIMITS.textTitle, default: fallback });

export const BADGE_MAX = 24;
export const CTA_MAX = THEME_LIMITS.heroCta;

/** Aktionsbanner: farbige Fläche mit Bild, z. B. für den Adventskalender */
export const promoSection = defineSection({
  type: "promo",
  label: "Aktionsbanner",
  group: "banner",
  description: "Farbige Fläche mit Badge, Text, Knopf und Bild – für Aktionen und Neuheiten.",
  wide: false,
  media: true,
  settings: {
    title: title("Unsere Aktion"),
    badge: text({
      label: "Badge",
      max: BADGE_MAX,
      help: "Kurz, z. B. „Neu“ oder „Nur im Dezember“",
    }),
    text: textarea({ label: "Text", max: THEME_LIMITS.heroText }),
    cta: text({ label: "Knopf", max: CTA_MAX, default: "Mehr erfahren" }),
    ctaLink: link({ label: "Ziel des Knopfs", help: "Leer = kein Knopf" }),
    image: image({ label: "Bild" }),
    imageSide: select({
      label: "Bild steht",
      options: { rechts: "Rechts", links: "Links" },
      default: "rechts",
    }),
    background: color({ label: "Hintergrund", help: "Aus = Hauptfarbe" }),
  },
});

/** Bild mit Text: z. B. Community, Über uns */
export const imageTextSection = defineSection({
  type: "image-text",
  label: "Bild mit Text",
  group: "inhalt",
  description: "Bild neben einem Text mit Überschrift und Knopf.",
  wide: false,
  media: true,
  settings: {
    title: title(),
    text: richtext({
      label: "Text",
      max: 2000,
      help: "**fett**, [Linktext](/ueber-uns), „- “ für Listen",
    }),
    cta: text({ label: "Knopf", max: CTA_MAX }),
    ctaLink: link({ label: "Ziel des Knopfs", help: "Leer = kein Knopf" }),
    image: image({ label: "Bild" }),
    imageSide: select({
      label: "Bild steht",
      options: { links: "Links", rechts: "Rechts" },
      default: "links",
    }),
  },
});

/**
 * Video (Sprint Q10, Len 31.12.): YouTube- oder Vimeo-Link mit Überschrift, Text und Knopf.
 * Zwei-Klick: Bis zum Tipp zeigt der Shop nur das Vorschaubild vom eigenen Server.
 */
export const VIDEO_LINK_MAX = 300;
export const videoSection = defineSection({
  type: "video",
  label: "Video",
  group: "inhalt",
  description:
    "YouTube- oder Vimeo-Video mit Überschrift, Text und Knopf – lädt erst, wenn jemand auf Abspielen tippt.",
  wide: false,
  media: true,
  settings: {
    video: text({
      label: "Video-Link",
      max: VIDEO_LINK_MAX,
      help: "Link zu YouTube oder Vimeo, z. B. https://youtu.be/… oder https://vimeo.com/…",
    }),
    title: title(),
    text: richtext({
      label: "Text",
      max: 2000,
      help: "**fett**, [Linktext](/ueber-uns), „- “ für Listen",
    }),
    cta: text({ label: "Knopf", max: CTA_MAX }),
    ctaLink: link({ label: "Ziel des Knopfs", help: "Leer = kein Knopf" }),
    layout: select({
      label: "Aufbau",
      options: { gross: "Video groß, Text darüber", neben: "Video neben dem Text" },
      default: "gross",
    }),
    videoSide: select({
      label: "Video steht (bei „neben dem Text“)",
      options: { links: "Links", rechts: "Rechts" },
      default: "links",
    }),
    poster: image({
      label: "Eigenes Vorschaubild",
      help: "Leer = Vorschaubild des Videos (vom eigenen Server geladen)",
    }),
  },
});

export const ACCORDION_QUESTION_MAX = 160;
export const ACCORDION_ANSWER_MAX = 1500;

/**
 * Akkordeon und FAQ in einem: Fragen, die sich aufklappen lassen (ohne JavaScript, <details>).
 * Als FAQ ausgezeichnet bekommen Suchmaschinen die Fragen als FAQPage.
 */
export const accordionSection = defineSection({
  type: "accordion",
  label: "Akkordeon / FAQ",
  group: "inhalt",
  description: "Fragen und Antworten zum Aufklappen.",
  wide: false,
  media: false,
  settings: {
    title: title("Häufige Fragen"),
    faq: toggle({
      label: "Als FAQ für Suchmaschinen",
      default: true,
      help: "Nur einmal je Seite einschalten",
    }),
    firstOpen: toggle({ label: "Erste Frage offen", default: false }),
  },
  blocks: {
    item: defineBlock({
      label: "Frage",
      settings: {
        question: text({ label: "Frage", max: ACCORDION_QUESTION_MAX }),
        answer: richtext({ label: "Antwort", max: ACCORDION_ANSWER_MAX }),
      },
    }),
  },
  maxBlocks: 30,
  presetBlocks: [
    { type: "item", settings: { question: "Wie lange dauert der Versand?" } },
    { type: "item", settings: { question: "Kann ich zurückgeben?" } },
  ],
});

/** Suche: großes Suchfeld mit Vorschlägen, z. B. für Ersatzteile nach Herstellernummer */
export const searchSection = defineSection({
  type: "search",
  label: "Suche",
  group: "produkte",
  description: "Großes Suchfeld für Artikelname, Herstellernummer und Gerätemodell.",
  wide: false,
  media: false,
  settings: {
    title: title("Wonach suchst du?"),
    text: textarea({ label: "Text", max: 300 }),
    placeholder: text({
      label: "Text im Suchfeld",
      max: 60,
      default: "Herstellernummer, Modell oder Artikel",
    }),
    examples: select({
      label: "Links unter dem Suchfeld",
      default: "beliebt",
      options: {
        beliebt: "Beliebtes aus dem Shop, dann eigene",
        eigene: "Nur eigene Beispiele",
      },
      help: "Beliebt = was Besucher in den letzten 60 Tagen am meisten suchen, anklicken und kaufen",
    }),
    examplesLabel: text({ label: "Text vor den Links", max: 30, default: "Beliebt:" }),
    camera: toggle({
      label: "Kamera-Knopf zeigen",
      default: false,
      help: "Kunden lesen die Nummer vom Typenschild mit der Handy-Kamera – das Foto bleibt auf dem Handy. Gilt auch für die Suchseite.",
    }),
    background: color({ label: "Hintergrund", help: "Aus = Fläche des Themes" }),
  },
  blocks: {
    example: defineBlock({
      label: "Eigenes Beispiel",
      settings: { term: text({ label: "Suchwort", max: 60, help: "Ein Tipp startet die Suche" }) },
    }),
  },
  maxBlocks: 8,
});

/** Schritte: „So funktioniert’s“ mit Nummern */
export const stepsSection = defineSection({
  type: "steps",
  label: "Schritte",
  group: "inhalt",
  description: "Nummerierte Schritte, z. B. „So funktioniert’s“.",
  wide: false,
  media: true,
  settings: { title: title("So funktioniert’s") },
  blocks: {
    step: defineBlock({
      label: "Schritt",
      settings: {
        title: text({ label: "Titel", max: 60 }),
        text: textarea({ label: "Text", max: 300 }),
        image: image({ label: "Bild", help: "Optional, statt der Nummer" }),
      },
    }),
  },
  maxBlocks: 6,
  presetBlocks: [
    { type: "step", settings: { title: "Box wählen" } },
    { type: "step", settings: { title: "Bestellen" } },
    { type: "step", settings: { title: "Auspacken" } },
  ],
});

/** Logo-Leiste: z. B. „Bekannt aus“ */
export const logosSection = defineSection({
  type: "logos",
  label: "Logo-Leiste",
  group: "vertrauen",
  description: "Logos nebeneinander, z. B. Presse oder Partner.",
  wide: false,
  media: false,
  settings: {
    title: title("Bekannt aus"),
    muted: toggle({ label: "Logos grau", default: true, help: "Farbig beim Darüberfahren" }),
  },
  blocks: {
    logo: defineBlock({
      label: "Logo",
      settings: {
        name: text({ label: "Name", max: 60, help: "Für Screenreader und wenn kein Bild da ist" }),
        image: image({ label: "Logo" }),
        link: link({ label: "Link" }),
      },
    }),
  },
  maxBlocks: 12,
  presetBlocks: [{ type: "logo" }, { type: "logo" }, { type: "logo" }, { type: "logo" }],
});

export const QUOTE_MAX = 400;

/**
 * Kundenstimmen: Zitate, die der Händler selbst einträgt. Keine Sterne und keine Auszeichnung
 * als Bewertung – echte Bewertungen kommen aus Phase R (UWG § 5b: Herkunft muss klar sein).
 */
export const testimonialsSection = defineSection({
  type: "testimonials",
  label: "Kundenstimmen",
  group: "vertrauen",
  description: "Zitate von Kundinnen und Kunden mit Namen.",
  wide: false,
  media: true,
  settings: {
    title: title("Das sagen unsere Kunden"),
    note: text({
      label: "Hinweis zur Herkunft",
      max: 120,
      help: "Z. B. „Aus E-Mails an uns, gekürzt“",
    }),
  },
  blocks: {
    quote: defineBlock({
      label: "Stimme",
      settings: {
        text: textarea({ label: "Zitat", max: QUOTE_MAX }),
        name: text({ label: "Name", max: 60 }),
        detail: text({ label: "Zusatz", max: 60, help: "Z. B. Ort oder „Kundin seit 2024“" }),
        image: image({ label: "Foto" }),
      },
    }),
  },
  maxBlocks: 12,
  presetBlocks: [{ type: "quote" }, { type: "quote" }, { type: "quote" }],
});

/** Wort-Wechsler: „Überraschung für [Genießer / Familien / …]“ */
export const wordRotatorSection = defineSection({
  type: "word-rotator",
  label: "Wort-Wechsler",
  group: "banner",
  description: "Große Zeile, in der ein Wort wechselt.",
  wide: false,
  media: false,
  settings: {
    before: text({ label: "Text davor", max: 60, default: "Überraschungen für" }),
    after: text({ label: "Text danach", max: 60 }),
    cta: text({ label: "Knopf", max: CTA_MAX }),
    ctaLink: link({ label: "Ziel des Knopfs", help: "Leer = kein Knopf" }),
  },
  blocks: {
    word: defineBlock({
      label: "Wort",
      settings: { text: text({ label: "Wort", max: 30 }) },
    }),
  },
  maxBlocks: 10,
  presetBlocks: [
    { type: "word", settings: { text: "Genießer" } },
    { type: "word", settings: { text: "Familien" } },
    { type: "word", settings: { text: "Entdecker" } },
  ],
});

/**
 * Newsletter (W4, docs/NEWSLETTER.md): Anmeldung mit Double-Opt-in. Der Einwilligungstext unter
 * dem Feld ist fest (Nachweis), Überschrift, Text und Knopf sind frei.
 */
export const newsletterSection = defineSection({
  type: "newsletter",
  label: "Newsletter",
  group: "vertrauen",
  description: "Anmeldung zum Newsletter mit Bestätigung per Mail (Double-Opt-in).",
  wide: false,
  media: false,
  settings: {
    title: title("Nichts mehr verpassen"),
    text: textarea({
      label: "Text",
      max: 300,
      default: "Neuheiten und Angebote als Erste erfahren – abmelden geht jederzeit.",
    }),
    cta: text({ label: "Knopf", max: CTA_MAX, default: "Anmelden" }),
    background: color({ label: "Hintergrund", help: "Aus = Fläche des Themes" }),
  },
});

/**
 * Kontaktformular (Sprint W9): Anfrage per Mail an den Händler. Die Themen sind optional und
 * erscheinen als Auswahlfeld, z. B. Modelle oder Anlässe.
 */
export const contactFormSection = defineSection({
  type: "contact-form",
  label: "Kontaktformular",
  group: "inhalt",
  description: "Formular für Anfragen mit Name, E-Mail, Thema und Nachricht – kommt per Mail an.",
  wide: false,
  media: false,
  settings: {
    title: title("Schreib uns"),
    text: textarea({ label: "Text", max: 400 }),
    topicLabel: text({
      label: "Name der Auswahl",
      max: 60,
      default: "Worum geht es?",
      help: "Nur sichtbar, wenn es Themen gibt",
    }),
    cta: text({ label: "Knopf", max: CTA_MAX, default: "Anfrage senden" }),
    background: color({ label: "Hintergrund", help: "Aus = Fläche des Themes" }),
  },
  blocks: {
    topic: defineBlock({
      label: "Thema",
      settings: { text: text({ label: "Thema", max: 80 }) },
    }),
  },
  maxBlocks: 20,
});
