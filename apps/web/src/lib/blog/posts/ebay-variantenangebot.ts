import type { BlogPost } from "../types";

export default {
  slug: "ebay-variantenangebot",
  title: "eBay Variantenangebot: ein Angebot mit Auswahl nach Größe oder Farbe",
  seoTitle: "eBay Variantenangebot aus der Warenwirtschaft",
  description:
    "eBay Variantenangebot mit wawisys: Artikel mit Größen oder Farben gehen als ein Angebot mit Auswahl zu eBay – Preis und Bestand je Variante.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: [
    "eBay Variantenangebot",
    "eBay Varianten",
    "eBay Angebot mit Auswahl",
    "eBay Variantengruppe",
  ],
  answer:
    "Ein eBay Variantenangebot ist ein Angebot, in dem der Käufer Größe, Farbe oder Sorte selbst auswählt. In wawisys wird jeder Artikel mit mindestens zwei Varianten automatisch so eingestellt: Du wählst Kategorie und Merkmale einmal für den Artikel und hakst die Varianten an, die zu eBay sollen. Preis und Bestand gelten je Variante.",
  body: `
    Ein T-Shirt in fünf Größen als fünf einzelne eBay-Angebote ist unübersichtlich – für dich und für Käufer. Mit dem eBay Variantenangebot steht der Artikel einmal bei eBay, und der Käufer wählt die Größe. Das ergänzt die [eBay-Anbindung](/blog/ebay-anbindung) von wawisys.

    ## Wie stelle ich ein eBay Variantenangebot ein?

    1. Im Artikel auf „Bei eBay verkaufen“ tippen. Bei mehreren Varianten steht dort „Ein Angebot mit Auswahl“.
    2. Eine eBay-Kategorie wählen und Merkmale eintragen, die für alle Varianten gelten, z. B. „Marke: …“.
    3. Die Varianten anhaken, die zu eBay sollen, und auf Wunsch je Variante einen eigenen Preis eintragen.
    4. „Bei eBay einstellen“ tippen.

    Die Optionen deines Artikels – etwa Größe oder Farbe – werden bei eBay zur Auswahl. Haben Varianten eigene Bilder, wechselt bei eBay das Bild mit der ersten Option, zum Beispiel mit der Farbe.

    ## Was passiert mit Bestand und Bestellungen?

    Bestand und Preis gleicht wawisys alle fünf Minuten je Variante ab. Eine Variante ohne Bestand bleibt im Angebot und ist bei eBay ausverkauft, bis wieder Ware da ist. Kauft jemand eine Größe, kommt die Bestellung mit genau dieser Variante herein und bucht ihren Bestand ab – wie jede Bestellung aus dem Shop. Mehr dazu, wie ein [Bestand für alle Kanäle](/blog/lager-und-mindestbestand) funktioniert.

    ## Was ist mit Varianten, die schon einzeln bei eBay laufen?

    Sie bleiben, wie sie sind. Im Artikel steht dann „Als Gruppe neu einstellen“. Damit beendet wawisys die Einzelangebote und stellt den Artikel als ein Angebot mit Auswahl neu ein. eBay kann Einzelangebote nicht in ein Variantenangebot umwandeln, deshalb gehen Beobachter und Verkaufszahlen der alten Angebote verloren. Wann sich das lohnt, entscheidest du je Artikel.
  `,
  faq: [
    {
      q: "Muss jede Variante im eBay Variantenangebot sein?",
      a: "Nein. Du hakst an, welche Varianten zu eBay sollen. Eine abgewählte Variante nimmt wawisys beim nächsten Aktualisieren aus dem Angebot.",
    },
    {
      q: "Kann jede Variante einen anderen eBay-Preis haben?",
      a: "Ja. Je Variante trägst du einen eigenen Preis ein; bleibt das Feld leer, gilt der Shop-Preis der Variante.",
    },
  ],
  related: ["ebay-anbindung", "lager-und-mindestbestand", "teillieferung-bei-ebay-und-amazon"],
} satisfies BlogPost;
