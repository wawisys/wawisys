import type { BlogPost } from "../types";

export default {
  slug: "bewertungen-in-google-shopping",
  title: "Bewertungen in Google Shopping, auf der Startseite und als Siegel",
  seoTitle: "Bewertungen in Google Shopping – mit wawisys",
  description:
    "Bewertungen in Google Shopping per Feed, echte Bewertungen auf der Startseite, ein Siegel mit Durchschnitt – dazu API, Webhooks und Claude für Bewertungen.",
  date: "2026-12-24",
  kind: "Neu",
  keywords: [
    "Bewertungen in Google Shopping",
    "Bewertungs-Siegel",
    "Kundenbewertungen Startseite",
    "Google Merchant Center Produktbewertungen",
    "Bewertungen API",
  ],
  answer:
    "Für Bewertungen in Google Shopping liefert wawisys einen Feed mit allen veröffentlichten Produktbewertungen, den du in Google Merchant Center einträgst. Im Shop zeigt der Abschnitt „Bewertungen“ echte Bewertungen als Karussell oder Raster, und ein schwebendes Siegel zeigt den Durchschnitt auf jeder Seite. Über API, Webhooks und Claude liest du Bewertungen und antwortest auf sie.",
  body: `
    Deine [Produktbewertungen](/blog/produktbewertungen) stehen bisher auf der Produktseite. Jetzt arbeiten sie auch an anderen Stellen: auf der Startseite, am Rand jeder Seite, in Google und in anderen Programmen.

    ## Wie zeige ich echte Bewertungen auf der Startseite?

    Im [Seiten-Baukasten](/blog/seiten-baukasten) gibt es den Abschnitt „Bewertungen“ in der Gruppe „Vertrauen“:

    1. Unter Shop gestalten auf „Seiten gestalten“ tippen.
    2. „Abschnitt hinzufügen“ → „Bewertungen“ wählen.
    3. Karussell oder Raster wählen, dazu „Ab 4 Sternen“, „Nur 5 Sterne“ oder „Alle Sterne“ und die Anzahl.
    4. Veröffentlichen.

    Der Abschnitt zeigt die neuesten veröffentlichten Bewertungen mit Text, je mit Link zum Artikel. Durchschnitt und Anzahl zählen immer alle Bewertungen. Wählst du nur die guten, steht das als Satz darunter, denn eine Auswahl darf nicht als Gesamtbild gelten. Der Abschnitt „Kundenstimmen“ bleibt für Zitate, die du selbst einträgst.

    ## Was zeigt das Bewertungs-Siegel?

    Unter Shop gestalten → Aufbau schaltest du das Bewertungs-Siegel ein, unten links oder unten rechts. Es zeigt Sterne, Durchschnitt und Anzahl auf jeder Seite. Ein Tipp darauf öffnet die drei neuesten Bewertungen. Liegt der Knopf der Cookie-Leiste in derselben Ecke, rückt das Siegel darüber. Auf dem Handy weicht es der Kaufleiste der Produktseite aus.

    ## Wie bekomme ich Bewertungen in Google Shopping?

    Unter Einstellungen → Bewertungen steht unter „Sterne in Google Shopping“ die Adresse deines Feeds. Er enthält alle veröffentlichten Bewertungen im Format, das Google für Produktbewertungen vorgibt. In Google Merchant Center legst du die Adresse als Datenquelle für Produktbewertungen mit täglichem Abruf an. So kommen deine Bewertungen in Google Shopping, ohne dass du etwas exportierst.

    - Artikel erkennt Google über EAN und Artikelnummer.
    - Bewertungen mit [Dankeschön-Rabattcode](/blog/rabattcodes) sind gekennzeichnet, wie Google es verlangt.
    - Laut Google erscheinen Sterne erst ab 50 Bewertungen, und der Feed muss mindestens einmal im Monat abgerufen werden.

    Für ChatGPT Ads trägt der Produktfeed jetzt Anzahl und Durchschnitt der Bewertungen je Artikel.

    ## Wie verbinde ich Bewertungen mit anderen Programmen?

    Unter Einstellungen → API-Schlüssel gibt es die Berechtigungen „Bewertungen lesen“ und „Auf Bewertungen öffentlich antworten“. Die REST-API liefert Bewertungen mit Filtern nach Status, Sternen, Artikel und Zeitraum. Zwei neue Webhooks melden „Neue Bewertung“ und „Bewertung im Shop veröffentlicht“.

    Hast du [Claude verbunden](/blog/claude-verbinden), fragst du zum Beispiel: „Welche 1-Stern-Bewertungen haben noch keine Antwort?“ Claude liest sie und schlägt Antworten vor. Veröffentlicht wird eine Antwort erst, wenn du dem Text zugestimmt hast.
  `,
  faq: [
    {
      q: "Ab wann erscheinen Bewertungen in Google Shopping?",
      a: "Laut Google erst ab 50 Bewertungen im Feed. Nach dem ersten Eintragen dauert es einige Wochen, bis Google Bewertungen in Google Shopping anzeigt.",
    },
    {
      q: "Zeigt das Bewertungs-Siegel nur gute Bewertungen?",
      a: "Nein. Durchschnitt und Anzahl zählen alle veröffentlichten Bewertungen, und die drei neuesten erscheinen unabhängig von den Sternen.",
    },
    {
      q: "Muss ich den Feed für Google neu erzeugen, wenn neue Bewertungen kommen?",
      a: "Nein. Die Adresse liefert bei jedem Abruf alle aktuellen Bewertungen. Google holt sie für Bewertungen in Google Shopping regelmäßig ab.",
    },
  ],
  related: ["produktbewertungen", "shopbewertungen", "seiten-baukasten", "claude-verbinden"],
} satisfies BlogPost;
