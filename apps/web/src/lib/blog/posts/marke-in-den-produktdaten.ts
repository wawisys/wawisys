import type { BlogPost } from "../types";

export default {
  slug: "marke-in-den-produktdaten",
  title: "Marke in den Produktdaten: Hersteller je Artikel eintragen",
  seoTitle: "Marke in den Produktdaten festlegen – wawisys",
  description:
    "Marke in den Produktdaten: Hersteller je Artikel im Shop eintragen, damit Google die richtige Marke liest. Dazu SEO-Felder für viele Artikel per API.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: [
    "Marke in den Produktdaten",
    "strukturierte Daten Marke",
    "schema.org brand",
    "SEO-Titel per API",
  ],
  answer:
    "Die Marke in den Produktdaten sagt Suchmaschinen, von welchem Hersteller ein Artikel stammt. In wawisys trägst du sie auf der Artikelseite im Feld „Marke“ ein. Ohne Eintrag lässt der Shop die Angabe weg. Für viele Artikel setzt du Marke, SEO-Titel, Meta-Beschreibung und Hauptkeyword über die REST-API oder mit Claude.",
  body: `
    Jede Produktseite enthält Daten, die nur Suchmaschinen lesen: Name, Preis, Verfügbarkeit und Bilder. Bisher stand dort als Marke immer der Name des Shops. Das passt, wenn du nur eigene Ware verkaufst. Für Handelsware legst du die Marke in den Produktdaten jetzt selbst fest.

    ## Wo trage ich die Marke in den Produktdaten ein?

    1. Artikel öffnen.
    2. Unter der Beschreibung das Feld „Marke“ ausfüllen.
    3. „Speichern“ tippen.

    Das Feld ist freiwillig. Bleibt es leer, nennt der Shop keine Marke. Nutzt du den Produktfeed für ChatGPT Ads, nimmt er zuerst die Marke des Artikels und sonst die aus den Einstellungen der App.

    ## Was ändert sich bei den Preisangaben?

    Hat ein Artikel nur eine Variante, steht in den Daten ein fester Preis. Bei mehreren Varianten steht dort die Spanne vom niedrigsten bis zum höchsten Preis. Einstellen musst du dafür nichts.

    ## Geht das für viele Artikel auf einmal?

    Ja, über die REST-API und die [Verbindung mit Claude](/blog/claude-verbinden). Je Artikelnummer lassen sich dort setzen:

    - die Marke
    - der SEO-Titel
    - die Meta-Beschreibung
    - das [Hauptkeyword](/blog/hauptkeyword-festlegen)

    Felder, die du nicht angibst, bleiben unverändert. Welche Artikel einen besseren Titel brauchen, zeigt dir die Prüfung unter [SEO im Online-Shop](/blog/seo-im-online-shop).
  `,
  faq: [
    {
      q: "Welche Marke in den Produktdaten gilt bei Zubehör für andere Geräte?",
      a: "Die Marke des Herstellers, der das Zubehör produziert, nicht die Marke des Geräts. Für welches Gerät es passt, gehört in Titel und Beschreibung.",
    },
    {
      q: "Was passiert, wenn ich keine Marke eintrage?",
      a: "Der Shop lässt die Angabe in den Produktdaten weg. Der Artikel bleibt ganz normal im Shop und in der Sitemap.",
    },
  ],
  related: ["seo-im-online-shop", "google-shopping-feed", "bewertungen-in-google-shopping"],
} satisfies BlogPost;
