import type { BlogPost } from "../types";

export default {
  slug: "kategoriebeschreibung-im-online-shop",
  title: "Kategoriebeschreibung im Online-Shop: kurze Einleitung oben, ausführlicher Text unten",
  seoTitle: "Kategoriebeschreibung im Online-Shop – wawisys",
  description:
    "Kategoriebeschreibung in wawisys: Einleitung unter der Überschrift, Text mit Zwischenüberschriften unter den Artikeln – nur auf Seite 1, per API und Claude.",
  date: "2026-12-31",
  kind: "Neu",
  keywords: [
    "kategoriebeschreibung",
    "Kategorietext SEO",
    "SEO-Text für Kategorieseiten",
    "Kategorieseite optimieren",
  ],
  answer:
    "Eine Kategoriebeschreibung schreibst du in wawisys unter „Artikel“ → „Kategorien“ mit „Text schreiben“. Die Einleitung (bis 300 Zeichen) steht unter der Überschrift, der ausführliche Text mit Zwischenüberschriften, fett und Links unter den Artikeln. Beides erscheint nur auf Seite 1 der Kategorie. Ohne eigene Meta-Beschreibung nimmt Google die Einleitung.",
  body: `
    Kategorieseiten bekommen oft mehr Besuche aus Google als einzelne Artikel, weil Kunden allgemein suchen: „Kräutertee kaufen“ statt eines Produktnamens. Bisher stand dort nur die Überschrift mit der Artikelliste. Jetzt bekommt jede Kategorie eine eigene Kategoriebeschreibung.

    ## Wie schreibe ich eine Kategoriebeschreibung?

    Unter „Artikel“ → „Kategorien“ tippst du bei der Kategorie auf „Text schreiben“. Es öffnet sich eine eigene Seite mit drei Feldern: Name, „Einleitung (oben)“ und „Text (unter den Artikeln)“. Die Einleitung sind ein bis zwei Sätze, höchstens 300 Zeichen. Der Text darf ausführlich sein: Leerzeile für einen neuen Absatz, eine Raute für eine Zwischenüberschrift, Sterne für fett und Links auf eigene Artikel oder Seiten. Nach „Speichern“ steht alles sofort im Shop.

    ## Warum oben kurz und unten lang?

    Wer eine Kategorie öffnet, will Artikel sehen. Deshalb steht oben nur die kurze Einleitung, gleich danach kommt die Liste. Der ausführliche Text steht darunter, vor den [häufigen Fragen](/blog/faq-fuer-ki-suchmaschinen). So lesen ihn Kunden, die noch unsicher sind, und Google bekommt den vollen Text mit Zwischenüberschriften als H2.

    Einleitung und Text stehen nur auf Seite 1. Ab Seite 2 siehst du nur noch Artikel, damit derselbe Text nicht mehrfach bei Google steht.

    ## Was bringt die Kategoriebeschreibung für SEO?

    Ohne eigene Meta-Beschreibung im [SEO-Bereich](/blog/seo-im-online-shop) nimmt die Seite die Einleitung als Beschreibung in Google, sonst den Anfang des Textes. Die Onpage-Prüfung zählt Einleitung und Text für „Hauptkeyword im Text“. Auch die llms.txt für KI-Suchmaschinen beschreibt die Kategorie dann mit der Einleitung. Über die REST-API und die Claude-Verbindung lässt sich der Text ebenfalls setzen, etwa für viele Kategorien auf einmal.
  `,
  faq: [
    {
      q: "Wie lang sollte eine Kategoriebeschreibung sein?",
      a: "Die Einleitung höchstens 300 Zeichen, also ein bis zwei Sätze. Der Text unter den Artikeln darf länger sein; wichtig sind echte Antworten auf Kundenfragen statt Füllwörter.",
    },
    {
      q: "Steht der Text auch auf Seite 2 der Kategorie?",
      a: "Nein. Einleitung und Text stehen nur auf Seite 1, beim Blättern siehst du nur die Artikel.",
    },
    {
      q: "Kann Claude den Text für mich schreiben?",
      a: "Ja, über die Claude-Verbindung mit wawisys_update_category. Claude soll den Text vorher zeigen; gespeichert wirkt er sofort im Shop.",
    },
  ],
  related: ["seo-im-online-shop", "faq-fuer-ki-suchmaschinen", "faq-auf-produktseiten"],
} satisfies BlogPost;
