import type { BlogPost } from "../types";

export default {
  slug: "meta-titel-im-online-shop",
  title: "Meta-Titel im Online-Shop: Google-Titel, Beschreibung und Marke selbst festlegen",
  seoTitle: "Meta-Titel im Online-Shop festlegen",
  description:
    "Meta-Titel im Online-Shop mit wawisys: Google-Titel und Beschreibung je Artikel und Kategorie eintragen, dazu die Marke für die Produktdaten.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: [
    "Meta-Titel",
    "Meta-Beschreibung",
    "Google-Titel",
    "SEO für Online-Shops",
    "strukturierte Daten Marke",
  ],
  answer:
    "Der Meta-Titel ist die Überschrift, die eine Seite Suchmaschinen für das Suchergebnis vorschlägt. In wawisys trägst du ihn je Artikel und je Kategorie ein, zusammen mit einer kurzen Beschreibung. Bleiben die Felder leer, nimmt der Shop beim Artikel Titel und Beschreibung, bei der Kategorie ihren Namen. Für Artikel gibt es außerdem ein Feld für die Marke.",
  body: `
    Der Artikeltitel im Shop und die Überschrift im Suchergebnis haben verschiedene Aufgaben. Im Shop darf der Titel ausführlich sein. Bei Google zählt, dass die wichtigsten Wörter vorn stehen. Deshalb hat der Meta-Titel in wawisys jetzt ein eigenes Feld.

    ## Wo trage ich den Meta-Titel ein?

    - **Artikel:** Artikel öffnen und im Abschnitt „Suchmaschinen“ den Google-Titel und die Google-Beschreibung ausfüllen.
    - **Kategorie:** Unter „Artikel“ auf „Kategorien“ tippen und bei der Kategorie „Google-Titel und -Beschreibung“ aufklappen.

    Beim Artikel zählt das Formular die Zeichen mit. Als Richtwert empfehlen wir bis 60 Zeichen für den Titel und bis 160 für die Beschreibung, weil Suchergebnisse längere Texte oft abschneiden. Ein eigener Titel steht allein, der Shopname wird nicht angehängt.

    ## Übernimmt Google den Text immer?

    Nein. Google kann einen anderen Titel oder einen anderen Ausschnitt der Seite zeigen, wenn er besser zur Suche passt. Ein klarer Text, der zum Inhalt der Seite passt, ist trotzdem der beste Vorschlag. Wie Kunden Artikel in deinem Shop selbst finden, steht im Beitrag zur [Suche im Online-Shop](/blog/suche-im-online-shop).

    ## Wofür ist das Feld „Marke“?

    Jede Produktseite enthält Daten, die Suchmaschinen lesen: Name, Preis, Verfügbarkeit und Bilder. Trägst du beim Artikel eine Marke ein, steht sie dort dabei. Ohne Eintrag lässt der Shop die Angabe weg. Bisher stand an dieser Stelle der Name des Shops, und das passt nur, wenn du ausschließlich eigene Ware verkaufst.

    Sind Bewertungen eingeschaltet, stehen auch sie in diesen Daten. Mehr dazu: [Bewertungen in Google Shopping](/blog/bewertungen-in-google-shopping).

    ## Geht das auch für viele Artikel auf einmal?

    Ja, über die REST-API und die [Verbindung mit Claude](/blog/claude-verbinden). Marke, Google-Titel und Google-Beschreibung lassen sich dort je Artikelnummer setzen. Felder, die du nicht angibst, bleiben unverändert.
  `,
  faq: [
    {
      q: "Muss ich für jeden Artikel einen Meta-Titel schreiben?",
      a: "Nein. Leere Felder füllt der Shop aus Titel und Beschreibung des Artikels. Eigene Texte lohnen sich zuerst bei den Artikeln und Kategorien, nach denen viel gesucht wird.",
    },
    {
      q: "Was trage ich als Marke ein, wenn ich Zubehör für andere Geräte verkaufe?",
      a: "Die Marke des Herstellers, der das Zubehör produziert, nicht die Marke des Geräts. Für welches Gerät es passt, gehört in Titel und Beschreibung.",
    },
  ],
  related: [
    "suche-im-online-shop",
    "bewertungen-in-google-shopping",
    "inhaltsseiten-und-weiterleitungen",
  ],
} satisfies BlogPost;
