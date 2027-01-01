import type { BlogPost } from "../types";

export default {
  slug: "rabatte-auf-marktplaetzen",
  title: "Rabatte auf Marktplätzen: eine Aktion für Shop, eBay, Amazon und OTTO",
  seoTitle: "Rabatte auf Marktplätzen automatisch – wawisys",
  description:
    "Rabatte auf Marktplätzen ohne Handarbeit: Ein befristeter Rabatt aus dem Shop gilt auf Wunsch auch bei eBay, Amazon und OTTO und endet dort von selbst.",
  date: "2027-01-01",
  kind: "Neu",
  keywords: [
    "Rabatte auf Marktplätzen",
    "Rabattaktion eBay Amazon OTTO",
    "Preise auf Marktplätzen ändern",
    "Marktplatzpreise automatisch anpassen",
  ],
  answer:
    "Rabatte auf Marktplätzen schaltest du in wawisys je Marktplatz ein. Läuft im Shop ein befristeter Rabatt, überträgt der Abgleich den Rabattpreis auch zu eBay, Amazon oder OTTO. Nach dem Ende geht von selbst wieder der normale Preis raus. Hat ein Angebot dort einen eigenen Preis, sinkt dieser um denselben Prozentsatz.",
  body: `
    Im Shop läuft „20 % bis Sonntag“, bei eBay steht derselbe Artikel zum alten Preis. Wer das angleichen will, ändert jedes Angebot von Hand und muss am Montag daran denken, alles zurückzustellen. Bleibt ein Artikel dabei liegen, verkaufst du ihn weiter zum Aktionspreis. Rabatte auf Marktplätzen laufen jetzt mit dem Shop mit.

    ## Wie schalte ich Rabatte auf Marktplätzen ein?

    1. Einstellungen → Marktplätze öffnen.
    2. Beim verbundenen Marktplatz „Befristete Rabatte auch zu eBay übertragen“ anhaken, bei Amazon und OTTO genauso.
    3. Übernehmen. Ab dann gehen alle laufenden und künftigen Rabatte mit.

    Von Haus aus ist das aus. Jeder Marktplatz hat seinen eigenen Haken, denn die Gebühren und damit deine [Marge](/blog/marge-berechnen) unterscheiden sich. Den Rabatt selbst legst du wie gewohnt an, für einen Artikel oder als [Rabattaktion auf mehrere Artikel](/blog/rabatt-auf-mehrere-artikel).

    ## Welcher Preis gilt auf dem Marktplatz?

    Hat das Angebot keinen eigenen Preis, gilt der Rabattpreis aus dem Shop. Viele Händler verkaufen auf Marktplätzen etwas teurer, um die Gebühren aufzufangen. Dann sinkt der eigene Preis um denselben Prozentsatz: Aus 24,00 € werden bei 20 % Rabatt 19,20 €.

    Übertragen wird nur der neue Preis. Einen Streichpreis oder ein Enddatum wie beim [Streichpreis im Online-Shop](/blog/streichpreis-im-online-shop) schickt wawisys nicht mit.

    ## Wann beginnt und endet der Rabatt dort?

    wawisys gleicht alle fünf Minuten mit dem Marktplatz ab. Start und Ende kommen also kurz nach dem Shop an, und der Marktplatz selbst kann noch etwas brauchen. Beendest du den Rabatt vorzeitig, geht mit dem nächsten Abgleich wieder der normale Preis raus. Verbunden wird jeder Marktplatz einmalig, zum Beispiel über die [eBay-Anbindung](/blog/ebay-anbindung).
  `,
  faq: [
    {
      q: "Gelten Rabatte auf Marktplätzen automatisch?",
      a: "Nein, erst wenn du sie je Marktplatz einschaltest. Ohne Haken bleibt dort der normale Preis, auch wenn im Shop eine Aktion läuft.",
    },
    {
      q: "Werden auch Rabattcodes und Staffelpreise übertragen?",
      a: "Nein. Übertragen werden nur befristete Rabatte. Rabattcodes, Staffelpreise und Preise für Kundengruppen gibt es nur im eigenen Shop.",
    },
    {
      q: "Was passiert, wenn der Abgleich gerade nicht klappt?",
      a: "Dann bleibt der letzte Preis stehen, bis der Abgleich wieder läuft. Den Fehler zeigt wawisys unter Einstellungen → Marktplätze. Schau dort nach, wenn eine Aktion endet.",
    },
  ],
  related: ["rabatt-auf-mehrere-artikel", "ebay-anbindung", "marge-berechnen"],
} satisfies BlogPost;
