import type { BlogPost } from "../types";

export default {
  slug: "seiten-baukasten",
  title: "Seiten-Baukasten: Startseite und Landingpages ohne Code gestalten",
  seoTitle: "Seiten-Baukasten: Shop-Seiten ohne Code gestalten",
  description:
    "Mit dem Seiten-Baukasten von wawisys baust du Startseite, Landingpages, Kopf- und Fußbereich aus Abschnitten – mit Live-Vorschau, Entwurf und Versionen.",
  date: "2026-12-10",
  kind: "Neu",
  keywords: [
    "Seiten-Baukasten",
    "Landingpage erstellen",
    "Shop gestalten",
    "Startseite Online-Shop",
    "Shop-Editor",
  ],
  answer:
    "Der Seiten-Baukasten ist der Shop-Editor von wawisys: Du baust Startseite, Landingpages, Kopf- und Fußbereich sowie die Bereiche unter Produkt- und Kategorieseiten aus fertigen Abschnitten wie Banner, Artikel-Auswahl, FAQ oder Kundenstimmen. Die Vorschau zeigt jede Änderung sofort, alles wird als Entwurf gespeichert und erst mit „Veröffentlichen“ sichtbar.",
  body: `
    Eine gute Startseite verkauft. Damit du dafür keine Agentur und keinen Code brauchst, gibt es in wawisys den Seiten-Baukasten – den Shop-Editor mit Live-Vorschau.

    ## Welche Seiten kann ich gestalten?

    - Die **Startseite** deines Shops.
    - **Landingpages** für Aktionen, Saisonware oder Anzeigen.
    - **Kopf- und Fußbereich** auf allen Seiten.
    - Die Bereiche **unter Produkt- und Kategorieseiten**, z. B. für Vorteile oder Fragen.

    ## Welche Abschnitte gibt es?

    Banner, Boxen-Kacheln, Artikel-Auswahl, Slider, Laufband, FAQ, Kundenstimmen, [Newsletter-Anmeldung](/blog/newsletter-double-opt-in) und mehr. Jeder Abschnitt besteht aus Blöcken mit Texten, Bildern, Artikeln und Farben.

    ## Wie baue ich eine Seite im Seiten-Baukasten?

    1. Links „Shop-Editor“ wählen – oder unter Einstellungen → „Shop gestalten“ „Shop-Editor öffnen“ tippen.
    2. Oben die Seite wählen, z. B. „Startseite“, oder „Landingpage anlegen“.
    3. „Abschnitt hinzufügen“ tippen und einen Abschnitt wählen; mit Pfeilen oder Ziehen verschieben.
    4. Einen Abschnitt antippen und rechts Texte, Bilder, Artikel und Farben einstellen – die Vorschau zeigt es sofort.
    5. „Veröffentlichen“ bringt alles in den Shop.

    Alles wird automatisch als Entwurf gespeichert. Rückgängig und Wiederholen gehen auch mit Strg/Cmd+Z und Strg/Cmd+Umschalt+Z. Frühere Versionen lassen sich unter „Shop gestalten“ in den Entwurf zurückholen.

    ## Was ist mit Farben und Schriften?

    Farben, Schriften und Aufbau des ganzen Shops stellst du unter „Shop gestalten“ ein. Mehr Gestaltung – eigene Schrift, Knopf- und Kartenstil, Zusatz-CSS – und „Entwurf aus Figma oder Claude übernehmen“ gibt es ab dem Tarif Shop. Hochgeladene Bilder verwaltest du in der [Medienverwaltung](/blog/medienverwaltung).

    ## Kann Claude Seiten bauen?

    Ja, im Entwurf: „Bau mir eine Landingpage für den Adventskalender“ genügt. Veröffentlichen kannst nur du – mehr dazu unter [Claude verbinden](/blog/claude-verbinden).

    ## Gut zu wissen

    - Eine neue Landingpage ist erst online, wenn du auch die Seite unter „Content“ veröffentlichst – siehe [Inhaltsseiten](/blog/inhaltsseiten-und-weiterleitungen).
    - Kundenstimmen nur mit echten Zitaten und einem Hinweis, woher sie stammen. Für echte Bewertungen gibt es [Produktbewertungen](/blog/produktbewertungen).
  `,
  faq: [
    {
      q: "Brauche ich Programmierkenntnisse für den Seiten-Baukasten?",
      a: "Nein. Seiten entstehen aus fertigen Abschnitten, die du mit Texten, Bildern, Artikeln und Farben füllst; die Live-Vorschau zeigt das Ergebnis sofort.",
    },
    {
      q: "Sehen Kunden meine Änderungen sofort?",
      a: "Nein. Alles wird als Entwurf gespeichert und erst mit „Veröffentlichen“ im Shop sichtbar. Ein Vorschau-Link zeigt den Entwurf 24 Stunden lang nur dir.",
    },
    {
      q: "Kann ich zu einer früheren Version zurück?",
      a: "Ja. Unter „Shop gestalten“ → „Frühere Versionen“ holt „In den Entwurf laden“ einen alten Stand zurück.",
    },
  ],
  related: [
    "kontaktformular-im-online-shop",
    "produktvideo-im-online-shop",
    "laufschrift-im-online-shop",
    "markenseite-im-online-shop",
    "shop-design-anpassen",
    "medienverwaltung",
    "inhaltsseiten-und-weiterleitungen",
    "ausverkaufte-artikel-ausblenden",
  ],
} satisfies BlogPost;
