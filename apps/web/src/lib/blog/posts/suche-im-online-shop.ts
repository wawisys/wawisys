import type { BlogPost } from "../types";

export default {
  slug: "suche-im-online-shop",
  title: "Suche im Online-Shop: Kunden finden Artikel nach Name und Nummer",
  seoTitle: "Suche im Online-Shop für große Sortimente",
  description:
    "Die Suche im Online-Shop findet Artikel nach Name, Kategorie, Artikelnummer und EAN. Dazu lassen sich lange Listen in wawisys jetzt Seite für Seite blättern.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: ["Suche im Online-Shop", "Shopsuche", "Artikelsuche", "Produktliste blättern"],
  answer:
    "Die Suche im Online-Shop steht bei wawisys in der Kopfzeile, auf dem Handy als Lupe. Sie findet aktive Artikel nach Name, Kategorie, Artikelnummer und EAN. Filter und Sortierung gelten auch für die Treffer. Listen mit mehr als 48 Artikeln teilt der Shop auf mehrere Seiten auf.",
  body: `
    Bei zwanzig Artikeln reicht ein Blick auf die Startseite. Bei fünfhundert Ersatzteilen will niemand scrollen, bis das richtige Modell auftaucht. Deshalb gibt es jetzt eine Suche im Online-Shop, und lange Listen lassen sich blättern.

    ## Was findet die Suche im Online-Shop?

    - **Name:** Jedes eingegebene Wort muss vorkommen, die Reihenfolge ist egal.
    - **Kategorie:** „Akku Gardena“ findet auch Artikel, die nur über ihre Kategorie zu „Akku“ gehören.
    - **Artikelnummer:** Der Anfang der SKU genügt.
    - **EAN:** Die vollständige Nummer findet genau den passenden Artikel.

    Umlaute, Leerzeichen und Bindestriche spielen keine Rolle: „Raeder“ findet „Räder“, und „S7MaxV“ findet „S7 MaxV“. Seit dem 30. Dezember gleicht sie auch kleine Tippfehler aus und kennt die [Herstellernummer](/blog/suche-nach-herstellernummer).

    ## Wie funktioniert das Blättern?

    „Alle Artikel“, Kategorien und Suchergebnisse zeigen 48 Artikel je Seite. Darüber steht, wie viele es insgesamt sind. Filter und Sortierung bleiben beim Blättern erhalten. Bisher endete eine Liste nach 120 Artikeln.

    ## Was ändert sich im Menü?

    Passen die Kategorien am Rechner nicht mehr in eine Zeile, stehen sie zusammen unter „Kategorien“ zum Aufklappen. Kurze Menüs bleiben, wie sie sind.

    ## Muss ich etwas einstellen?

    Nein. Suche und Blättern sind in jedem Shop da und übernehmen Farben und Ecken aus deinem Design. Damit Kunden Artikel gut finden, gehören Marke und Modell in den Namen. Wie du dazu die Adresse eines Artikels anpasst, steht unter [Produkt-URL ändern](/blog/produkt-url-aendern). Artikel für später merken sich Kunden auf der [Merkliste](/blog/merkliste-im-online-shop).
  `,
  faq: [
    {
      q: "Erscheinen die Ergebnisse der Suche im Online-Shop bei Google?",
      a: "Nein. Die Ergebnisseiten sind für Suchmaschinen gesperrt, weil sie keinen eigenen Inhalt haben. Artikel und Kategorien sind davon nicht betroffen.",
    },
    {
      q: "Findet die Suche auch ausverkaufte Artikel?",
      a: "Ja, sie sind wie in den Listen als ausverkauft gekennzeichnet. Mit dem Filter „Nur sofort lieferbare Artikel“ blendet der Kunde sie aus.",
    },
  ],
  related: ["produkt-url-aendern", "merkliste-im-online-shop", "untermenue-im-online-shop"],
} satisfies BlogPost;
