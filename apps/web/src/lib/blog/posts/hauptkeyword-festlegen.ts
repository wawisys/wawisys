import type { BlogPost } from "../types";

export default {
  slug: "hauptkeyword-festlegen",
  title: "Hauptkeyword festlegen: prüfen, ob der Suchbegriff an den richtigen Stellen steht",
  seoTitle: "Hauptkeyword festlegen und prüfen – wawisys",
  description:
    "Hauptkeyword festlegen: je Shop-Seite einen Suchbegriff eintragen und live sehen, ob er in Titel, Meta-Beschreibung, Überschrift, Adresse und Text steht.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: ["hauptkeyword festlegen", "Fokus-Keyword Shop", "Keyword im Titel prüfen"],
  answer:
    "Ein Hauptkeyword festlegen geht im SEO-Bereich von wawisys bei jeder Seite: Den Suchbegriff unter „Hauptkeyword“ eintragen. Schon beim Tippen zeigen Häkchen, ob er im Titel, in der Meta-Beschreibung, in der Überschrift, in der Adresse und im Text steht. Fehlt er im Titel oder in der Beschreibung, meldet die Prüfung eine Warnung.",
  body: `
    Titel und Beschreibung allein reichen nicht – sie müssen zum Suchbegriff passen, mit dem Kunden suchen. Darum kannst du jetzt ein Hauptkeyword festlegen, und der [SEO-Bereich](/blog/seo-im-online-shop) prüft, ob es dort steht, wo Google hinschaut.

    ## Wie kann ich ein Hauptkeyword festlegen?

    1. „SEO“ öffnen und bei einer Seite „Titel und Beschreibung“ tippen.
    2. Unter „Hauptkeyword“ den Suchbegriff eintragen, etwa „Mähroboter Akku“.
    3. Die Häkchen darunter zeigen sofort, wo er steht und wo er fehlt. Titel und Beschreibung gleich daneben anpassen und speichern.

    ## Wie genau vergleicht der Shop das Keyword?

    Die Prüfung achtet nicht auf Groß- und Kleinschreibung, ein Bindestrich zählt wie ein Leerzeichen, und die Wörter dürfen in anderer Reihenfolge stehen: „Akku für den Mähroboter“ passt zu „Mähroboter Akku“. In der Adresse gelten Umlaute wie im Link, also „maehroboter-akku“.

    ## Was meldet die Prüfung?

    - Hauptkeyword nicht im Titel oder nicht in der Meta-Beschreibung: Warnung, denn dort sieht der Kunde es in Google
    - nicht in der Überschrift, in der Adresse oder im Text: Hinweis
    - dasselbe Hauptkeyword auf mehreren Seiten: Warnung, weil sich die Seiten in Google Konkurrenz machen
    - kein Hauptkeyword gesetzt: Hinweis

    Willst du die Adresse an das Keyword anpassen, lies vorher [Produkt-URL ändern](/blog/produkt-url-aendern) – mit Weiterleitung bleiben bestehende Rankings erhalten.
  `,
  faq: [
    {
      q: "Wie viele Wörter sollte ich beim Hauptkeyword festlegen nehmen?",
      a: "Meist zwei bis vier, genau so, wie Kunden suchen – etwa „Roborock Seitenbürste“. Ein einzelnes Wort wie „Akku“ ist zu allgemein, ein ganzer Satz zu speziell.",
    },
    {
      q: "Wird das Hauptkeyword im Shop angezeigt?",
      a: "Nein. Es dient nur der Prüfung im SEO-Bereich; Kunden und Google sehen es nicht.",
    },
  ],
  related: ["seo-im-online-shop", "produkt-url-aendern", "faq-fuer-ki-suchmaschinen"],
} satisfies BlogPost;
