import type { BlogPost } from "../types";

export default {
  slug: "ausverkaufte-artikel-ausblenden",
  title: "Ausverkaufte Artikel ausblenden: nur lieferbare Teile auf Startseite und Landingpages",
  seoTitle: "Ausverkaufte Artikel ausblenden im Online-Shop – wawisys",
  description:
    "Ausverkaufte Artikel ausblenden mit einem Schalter in der Artikel-Auswahl: Startseite und Landingpages zeigen nur lieferbare Artikel, der Rest rückt nach.",
  date: "2026-12-30",
  kind: "Neu",
  keywords: [
    "ausverkaufte artikel ausblenden",
    "nur lieferbare artikel zeigen",
    "landingpage online-shop",
  ],
  answer:
    "Ausverkaufte Artikel ausblenden geht in wawisys je Abschnitt: In der „Artikel-Auswahl“ den Schalter „Nur lieferbare Artikel“ einschalten und veröffentlichen. Bei „Neueste“ und „Aus einer Kategorie“ rücken die nächsten lieferbaren Artikel nach, bei einer eigenen Auswahl fallen Ausverkaufte weg und die Reihenfolge bleibt.",
  body: `
    Eine Reihe „Beliebte Teile“, in der jede Kachel „ausverkauft“ zeigt, wirkt wie ein leerer Laden. Gerade auf Landingpages, die Besucher aus der Suche zuerst sehen, sollen nur Artikel stehen, die man auch kaufen kann. Deshalb kannst du ausverkaufte Artikel ausblenden – je Abschnitt mit einem Schalter.

    ## Wie kann ich ausverkaufte Artikel ausblenden?

    1. Im [Seiten-Baukasten](/blog/seiten-baukasten) die Seite öffnen, z. B. die Startseite oder eine Landingpage.
    2. Den Abschnitt „Artikel-Auswahl“ antippen.
    3. „Nur lieferbare Artikel“ einschalten – die Vorschau zeigt es sofort.
    4. „Veröffentlichen“ tippen.

    ## Was passiert mit der Anzahl der Kacheln?

    Bei „Neueste“ und „Aus einer Kategorie“ holt der Shop nur Artikel mit Bestand und füllt bis zur eingestellten Anzahl auf. Bei „Eigene Auswahl“ fallen ausverkaufte Artikel weg, die übrigen bleiben in deiner Reihenfolge. Sobald wieder Bestand da ist, erscheint der Artikel von selbst.

    ## Gilt das für den ganzen Shop?

    Nein, nur für den Abschnitt, in dem du den Schalter setzt. Kategorieseiten und die Suche zeigen weiter alle Artikel; dort hilft der Filter „Nur sofort lieferbare Artikel“. Alte Abschnitte bleiben, wie sie sind, bis du den Schalter einschaltest. Mehr zu Seiten aus Abschnitten steht unter [Inhaltsseiten und Weiterleitungen](/blog/inhaltsseiten-und-weiterleitungen).
  `,
  faq: [
    {
      q: "Kann ich ausverkaufte Artikel ausblenden, ohne sie zu deaktivieren?",
      a: "Ja. Der Schalter blendet sie nur in diesem Abschnitt aus. Der Artikel bleibt aktiv und erreichbar, und mit neuem Bestand ist er wieder dabei.",
    },
    {
      q: "Zählt ein Artikel mit einer lieferbaren Variante als lieferbar?",
      a: "Ja. Reicht der Bestand bei einer Variante, steht der Artikel in der Auswahl.",
    },
  ],
  related: ["seiten-baukasten", "inhaltsseiten-und-weiterleitungen", "google-shopping-feed"],
} satisfies BlogPost;
