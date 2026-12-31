import type { BlogPost } from "../types";

export default {
  slug: "suche-nach-herstellernummer",
  title: "Suche nach Herstellernummer: Ersatzteile im Shop schneller finden",
  seoTitle: "Suche nach Herstellernummer im Online-Shop",
  description:
    "Suche nach Herstellernummer im Online-Shop: OE-Nummern und Gerätemodelle je Artikel eintragen, Vorschläge beim Tippen zeigen und Tippfehler ausgleichen.",
  date: "2026-12-30",
  kind: "Neu",
  keywords: ["Suche nach Herstellernummer", "OE-Nummer", "Ersatzteile Shop", "Suchvorschläge"],
  answer:
    "Die Suche nach Herstellernummer findet in wawisys den passenden Artikel, auch wenn Kunden Leerzeichen, Punkte oder Bindestriche anders tippen. Die Nummern trägst du auf der Artikelseite ein, je Zeile eine. Sie stehen dann sichtbar auf der Produktseite. Beim Tippen zeigt das Suchfeld bis zu sechs Vorschläge mit Bild und Preis.",
  body: `
    Wer ein Ersatzteil braucht, hält oft das alte Teil in der Hand und tippt ab, was darauf steht. Bisher kannte der Shop nur deine eigene Artikelnummer und die EAN. Mit der Suche nach Herstellernummer führt jetzt auch die Nummer auf dem alten Teil zum richtigen Artikel.

    ## Wie richte ich die Suche nach Herstellernummer ein?

    1. Artikel öffnen.
    2. Unter „Herstellernummern“ je Zeile eine Nummer eintragen, auch OE- und Vergleichsnummern.
    3. Unter „Passt zu Modellen“ Geräte und Typnummern vom Typenschild ergänzen.
    4. „Speichern“ tippen.

    Im Feld „Suchwörter“ sammelst du andere Begriffe, etwa „Batterie“ beim Akku. Kunden sehen sie nicht. Für viele Artikel gehen alle drei Felder auch über die REST-API oder mit [Claude](/blog/claude-verbinden).

    ## Welche Schreibweisen findet die Suche?

    - **Trennzeichen:** „577 86 46-03“, „577.86.46.03“ und „577864603“ führen zum selben Artikel.
    - **Teil der Nummer:** Vier Zeichen genügen.
    - **Tippfehler:** Findet die Suche nichts, schlägt sie das ähnlichste Wort aus deinem Sortiment vor. Nummern ändert sie nie, denn eine andere Nummer ist ein anderes Teil.

    Die genaue Nummer steht immer oben. Danach kommen passende Modelle und Namen.

    ## Wie kommt das Suchfeld auf die Startseite?

    Unter „Shop gestalten“ gibt es den Abschnitt „Suche“ mit großem Feld, eigenem Text und Beispielen zum Antippen. In der Kopfzeile bleibt die [Suche im Online-Shop](/blog/suche-im-online-shop) wie bisher, jetzt ebenfalls mit Vorschlägen.
  `,
  faq: [
    {
      q: "Darf ich bei Nachbauteilen die Suche nach Herstellernummer nutzen?",
      a: "Der Shop zeigt die Nummern als „OE-Vergleich“ an. Schreib zusätzlich in die Beschreibung, von wem das Teil stammt, damit niemand ein Originalteil erwartet.",
    },
    {
      q: "Steht die Herstellernummer auch in den Daten für Google?",
      a: "Ja, als OE-Vergleichsnummer. Sie wird nicht als Nummer deines Artikels ausgegeben, weil das bei Nachbauteilen falsch wäre.",
    },
  ],
  related: [
    "suche-im-online-shop",
    "marke-in-den-produktdaten",
    "produkt-url-aendern",
    "ersatzteil-per-foto-finden",
  ],
} satisfies BlogPost;
