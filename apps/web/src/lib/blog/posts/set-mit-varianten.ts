import type { BlogPost } from "../types";

export default {
  slug: "set-mit-varianten",
  title: "Set mit Varianten: Geschenkset in S, M und L mit eigenem Inhalt",
  seoTitle: "Set mit Varianten: eigener Inhalt je Größe – wawisys",
  description:
    "Ein Set mit Varianten anlegen: Jede Größe oder Farbe des Sets bekommt ihren eigenen Inhalt. Lieferbar ist jede Variante, solange ihre Inhalte reichen.",
  date: "2026-12-27",
  kind: "Neu",
  keywords: [
    "Set mit Varianten",
    "Bundle mit Varianten",
    "Stückliste je Variante",
    "Geschenkset Größen",
  ],
  answer:
    "Ein Set mit Varianten legst du in wawisys wie jeden Artikel mit Optionen an, etwa Größe S, M und L, und gibst jeder Variante ihren eigenen Inhalt. Jede Variante ist so oft lieferbar, wie ihre Inhalte reichen. Eine Variante ohne Inhalt ist im Shop nicht bestellbar, bis du ihn einträgst.",
  body: `
    Ein Grillset mit Schürze in S, M oder L, ein Probierpaket mit 3 oder 6 Sorten, ein Starter-Kit in Rot oder Blau: Viele Bundles gibt es in mehreren Ausführungen. Bisher hatte ein [Set](/blog/sets-und-stuecklisten) in wawisys keine Varianten, du musstest je Ausführung ein eigenes Set anlegen. Jetzt geht ein Set mit Varianten – mit einer Produktseite und einer Auswahl für den Kunden.

    ## Wie lege ich ein Set mit Varianten an?

    1. Den Artikel mit Optionen anlegen, zum Beispiel „Größe“ mit S, M und L – oder bei einem bestehenden Set die Optionen ergänzen.
    2. Unter „Set (Stückliste)“ „Dieser Artikel ist ein Set“ anhaken.
    3. Für jede Variante die Inhalte mit Menge wählen: Größe S mit der Schürze in S, Größe L mit der Schürze in L.
    4. „Set speichern“ tippen.

    Ist der Inhalt fast gleich, tippst du bei einer Variante auf „Inhalt von … übernehmen“ und tauschst nur den Teil, der sich unterscheidet.

    ## Wie wird der Bestand bei einem Set mit Varianten berechnet?

    Jede Variante rechnet mit ihrem eigenen Inhalt. Sind 4 Schürzen in S und 2 in L da, ist das Set in S viermal und in L zweimal lieferbar – vorausgesetzt, die übrigen Teile reichen. Beim Verkauf gehen genau die Inhalte der gekauften Variante vom [Lager](/blog/lager-und-mindestbestand), beim Storno kommen sie zurück. Im Shop sieht der Kunde unter „Im Set enthalten“ den Inhalt der gewählten Variante.

    ## Was passiert mit einer Variante ohne Inhalt?

    Sie ist nicht bestellbar. Im Admin steht beim Set zum Beispiel „XL: noch kein Inhalt“, im Shop ist XL ausverkauft. Das schützt dich, wenn du eine neue Größe ergänzt: Sie geht erst in den Verkauf, wenn du festgelegt hast, was hineingehört.

    ## Gut zu wissen

    Wer einen bestehenden Artikel mit Varianten zum Set macht, bucht vorher den eigenen Bestand jeder Variante auf 0 – ein Set zählt nur seine Inhalte. Sets werden nicht eingekauft; der [Bestellvorschlag](/blog/einkauf-und-wareneingang) schlägt die Einzelteile vor.
  `,
  faq: [
    {
      q: "Kann ein Set mit Varianten je Größe einen anderen Inhalt haben?",
      a: "Ja. Jede Variante eines Sets hat ihre eigene Inhaltsliste mit Mengen; gleiche Inhalte übernimmst du mit einem Tipp von einer anderen Variante.",
    },
    {
      q: "Was sieht der Kunde, wenn eine Variante noch keinen Inhalt hat?",
      a: "Die Variante erscheint im Shop als ausverkauft und lässt sich nicht in den Warenkorb legen, bis du ihren Inhalt einträgst.",
    },
    {
      q: "Hat jede Variante eines Sets einen eigenen Preis?",
      a: "Ja. Wie bei jedem Artikel mit Varianten legst du den Preis je Variante fest, zum Beispiel teurer für die Größe mit mehr Inhalt.",
    },
  ],
  related: [
    "sets-und-stuecklisten",
    "lager-und-mindestbestand",
    "einkauf-und-wareneingang",
    "artikel-im-online-shop-anlegen",
  ],
} satisfies BlogPost;
