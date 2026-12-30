import type { BlogPost } from "../types";

export default {
  slug: "markenseite-im-online-shop",
  title: "Markenseite im Online-Shop: alle Artikel einer Marke mit Filtern",
  seoTitle: "Markenseite im Online-Shop anlegen – wawisys",
  description:
    "Markenseite im Online-Shop anlegen: Banner, Text über die Marke und darunter alle Artikel mit Filtern nach Modell und Kategorie. So geht es in wawisys.",
  date: "2026-12-30",
  kind: "Neu",
  keywords: ["markenseite im online-shop", "artikel nach modell filtern", "produktfilter"],
  answer:
    "Eine Markenseite im Online-Shop baust du in wawisys als Landingpage: Banner und Text einfügen, dann den Abschnitt „Artikelliste mit Filtern“ und als Wert der Option die Marke eintragen. Kunden sehen alle Artikel der Marke und filtern nach Modell und Kategorie.",
  body: `
    Wer ein Ersatzteil sucht, kennt Marke und Modell seines Geräts. Eine eigene Markenseite im Online-Shop bringt beides zusammen: oben ein paar Sätze zur Marke, darunter alle passenden Artikel – und Filter, mit denen in zwei Klicks nur noch die richtigen Teile übrig sind.

    ## Wie lege ich eine Markenseite im Online-Shop an?

    1. Im Shop-Editor „Landingpage anlegen“ wählen und die Seite nach der Marke benennen.
    2. „Banner“ und „Textblock“ oder „Bild mit Text“ einfügen und die Marke vorstellen.
    3. „Artikelliste mit Filtern“ einfügen und bei „Wert der Option“ die Marke eintragen, so wie sie an den Artikeln steht.
    4. Design veröffentlichen und die Seite unter „Content“ online stellen.

    Mehr zu den Abschnitten steht im Beitrag zum [Seiten-Baukasten](/blog/seiten-baukasten).

    ## Woher kommen die Modelle im Filter?

    Aus dem Feld „Passt zu Modellen“ am Artikel, das auch die [Suche nach Herstellernummern](/blog/suche-nach-herstellernummer) nutzt. Auf einer Markenseite erscheinen nur Einträge, die mit der Marke beginnen, also „Bosch Indego 350“, aber keine bloße Typnummer.

    ## Was sehen Kunden?

    Zwei Auswahlfelder, zum Beispiel „Modell“ und „Bauteil“, je mit der Anzahl der Artikel. Beides lässt sich verbinden; Werte ohne passenden Artikel verschwinden. Die Auswahl steht in der Adresse, du kannst also direkt auf „Messer für ein bestimmtes Modell“ verlinken.
  `,
  faq: [
    {
      q: "Zeigt die Markenseite im Online-Shop auch ausverkaufte Artikel?",
      a: "Ja, die Liste zeigt alle aktiven Artikel; ausverkaufte sind gekennzeichnet. Nur lieferbare Artikel zeigt der Abschnitt „Artikel-Auswahl“ mit dem Schalter „Nur lieferbare Artikel“.",
    },
    {
      q: "Geht das auch ohne Marke?",
      a: "Ja. Du kannst jede andere Option eintragen, eine Kategorie wählen oder beides leer lassen – dann stehen alle Artikel in der Liste.",
    },
  ],
  related: ["seiten-baukasten", "suche-nach-herstellernummer", "ausverkaufte-artikel-ausblenden"],
} satisfies BlogPost;
