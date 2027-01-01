import type { BlogPost } from "../types";

export default {
  slug: "feste-staffelpreise",
  title: "Feste Staffelpreise in Euro: ab 10 Stück 8,50 € statt krummer Prozente",
  seoTitle: "Feste Staffelpreise in Euro je Variante – wawisys",
  description:
    "Feste Staffelpreise in Euro je Variante: am Artikel eintragen, per CSV oder Excel importieren oder über die Schnittstelle setzen. Der Shop zeigt sie überall.",
  date: "2027-01-01",
  kind: "Neu",
  keywords: [
    "feste Staffelpreise",
    "Staffelpreise importieren",
    "Mengenstaffel in Euro",
    "Staffelpreise je Variante",
  ],
  answer:
    "Feste Staffelpreise legst du in wawisys je Variante in Euro an, zum Beispiel ab 10 Stück 8,50 € und ab 50 Stück 7,90 €. Das geht am Artikel, per Import aus CSV oder Excel und über die REST-API. Der Shop zeigt den Hinweis schon auf der Artikelkachel, die Stufen auf der Produktseite und im Warenkorb, wie viel bis zur nächsten fehlt.",
  body: `
    Fünf Prozent auf 8,99 € sind 8,54 €. Das rechnet sich, sieht auf einer Preisliste aber unfertig aus. Viele Händler denken in runden Beträgen: einzeln 8,99 €, ab 10 Stück 8,50 €, ab 50 Stück 7,90 €. Genau dafür gibt es jetzt feste Staffelpreise.

    ## Wie lege ich feste Staffelpreise an?

    1. Den Artikel öffnen und zum Abschnitt „Staffelpreise“ gehen.
    2. „Fester Preis je Variante“ wählen.
    3. Kundengruppe oder „Alle Kunden“, Variante, Menge und Preis je Stück eintragen und „Stufe speichern“ tippen.

    Der Preis muss unter dem normalen Preis der Variante liegen. Senkst du später den normalen Preis darunter, steht an der Stufe, dass sie nicht mehr wirkt. Für [Kundengruppen mit Nettopreisen](/blog/b2b-preise-im-online-shop) gibst du auch den Staffelpreis netto ein.

    ## Prozent oder fester Preis: was passt wann?

    Prozente gelten für alle Varianten des Artikels. Das spart Arbeit, wenn es viele Größen gibt. Ein fester Preis gilt für genau eine Variante und passt, wenn du mit runden Beträgen oder einer fertigen Preisliste arbeitest. Beides darf am selben Artikel stehen, der Kunde zahlt immer den niedrigsten Preis. Wie die Stufen in Prozent funktionieren, steht im Beitrag [Staffelpreise im Online-Shop](/blog/staffelpreise-im-online-shop).

    Für die Menge zählen weiterhin alle Varianten eines Artikels zusammen. Wer 5 kleine und 5 große Packungen kauft, hat 10 Stück erreicht.

    ## Wie importiere ich Staffelpreise aus einer Tabelle?

    Der [Artikel-Import](/blog/artikel-im-online-shop-anlegen) kennt die Spalte „Staffelpreise“. In die Zelle schreibst du Menge und Preis, mehrere Stufen trennt ein Semikolon:

    - „10: 8,50; 50: 7,90“ sind feste Preise für die Variante in dieser Zeile.
    - „10: 5 %“ ist ein Rabatt für den ganzen Artikel.
    - „keine“ entfernt die Stufen, eine leere Zelle lässt sie stehen.

    Der Probelauf nennt Zeilen, die er nicht lesen kann, bevor etwas geändert wird. Stufen für Kundengruppen fasst der Artikel-Import nicht an, dafür kannst du je Gruppe eine [Preisliste importieren](/blog/preisliste-importieren). Wer seine Artikel über die REST-API oder mit [Claude](/blog/claude-verbinden) pflegt, setzt die Staffeln dort auf dieselbe Weise.

    ## Wo sehen Kunden die Staffel?

    Schon auf der Artikelkachel steht „Staffelpreise ab 10 Stück“, also in Kategorien, in der Suche und auf der Startseite. Die Produktseite listet alle Stufen mit Stückpreis. Im Warenkorb heißt es dann „Noch 2 Stück, dann 8,50 € je Stück“. Der Hinweis erscheint nur, wenn die Stufe für diesen Kunden wirklich günstiger ist.
  `,
  faq: [
    {
      q: "Kann ich feste Staffelpreise und Prozente mischen?",
      a: "Ja, auch am selben Artikel. Die Rabatte addieren sich nicht, es gilt der niedrigste Preis für die erreichte Menge.",
    },
    {
      q: "Gelten die Stufen auch für Abos?",
      a: "Nein. Staffelpreise gelten beim Einmalkauf. Ein Abo hat seinen eigenen Preis und zählt auch bei der Menge nicht mit.",
    },
    {
      q: "Überschreibt der Import meine Staffeln?",
      a: "Nur dort, wo die Spalte „Staffelpreise“ gefüllt ist, und nur die Stufen für alle Kunden. Leere Zellen und Stufen für Kundengruppen bleiben, wie sie sind.",
    },
  ],
  related: ["staffelpreise-im-online-shop", "b2b-preise-im-online-shop", "marge-berechnen"],
} satisfies BlogPost;
