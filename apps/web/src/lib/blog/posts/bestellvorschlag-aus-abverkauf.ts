import type { BlogPost } from "../types";

export default {
  slug: "bestellvorschlag-aus-abverkauf",
  title: "Bestellvorschlag aus Abverkauf und Abo – nachbestellen, bevor es leer ist",
  seoTitle: "Bestellvorschlag aus Abverkauf und Abo",
  description:
    "Bestellvorschlag in wawisys: Menge aus dem Abverkauf der letzten 90 Tage, kommenden Abo-Lieferungen und der Lieferzeit, mit Reichweite und Mindestbestand.",
  date: "2026-12-26",
  kind: "Neu",
  keywords: ["Bestellvorschlag", "Disposition", "Nachbestellen", "Meldebestand"],
  answer:
    "Der Bestellvorschlag in wawisys rechnet mit deinem Abverkauf der letzten 90 Tage und den kommenden Abo-Lieferungen. Er schlägt einen Artikel vor, sobald der Bestand nicht mehr bis zum Eintreffen neuer Ware reicht, und zwar so viel, dass es danach noch die eingestellte Reichweite hält. Der Mindestbestand bleibt als Puffer, schon Bestelltes wird abgezogen.",
  body: `
    Ein fester Mindestbestand ist ein guter Anfang, aber er passt selten lange. Läuft ein Artikel plötzlich doppelt so gut, ist er leer, bevor die Nachbestellung da ist. Läuft er schlechter, liegt zu viel Geld im Regal. Wer Abos verkauft, weiß außerdem schon heute, was in drei Wochen rausgeht.

    ## Wie rechnet der Bestellvorschlag?

    wawisys schaut für jeden versendeten Artikel auf drei Dinge:

    - **Abverkauf:** wie viel in den letzten 90 Tagen verkauft wurde, abzüglich Stornos. Abo-Lieferungen zählen hier nicht mit, die kommen aus der Prognose. Hat ein Artikel weniger als 28 Tage Verkaufsdaten, zählt der Abverkauf noch nicht – dann rechnet wawisys nur mit Mindestbestand und Abos. Verkäufe im MHD-Angebot zählen nie mit.
    - **Abo-Lieferungen:** was laufende [Abos](/blog/abos-verkaufen) in der Zeit brauchen, im Takt vorausgerechnet, mit Pausen.
    - **Lieferzeit:** wie lange dein Lieferant braucht, aus den Angaben beim Lieferanten.

    Reicht der Bestand plus das, was schon bestellt ist, nicht bis zum Eintreffen der Ware (plus [Mindestbestand](/blog/lager-und-mindestbestand) als Puffer), steht der Artikel im Bestellvorschlag. Die Menge reicht dann noch die Reichweite lang, die du einstellst, und mindestens bis „Auffüllen bis“. Die Mindestmenge des Lieferanten wird aufgerundet.

    ## Ein Beispiel für den Bestellvorschlag

    Ein Espresso verkauft sich 45-mal in 90 Tagen, also einmal alle zwei Tage. Ein Abo bekommt alle vier Wochen zwei Packungen. Der Lieferant braucht 14 Tage, die Reichweite steht auf 4 Wochen. Bis die Ware da ist, gehen 7 Packungen weg. Für 14 Tage plus 4 Wochen braucht es 21 Packungen aus dem Abverkauf und 2 für das Abo, zusammen 23. Liegen noch 3 im Lager, schlägt wawisys 20 vor.

    ## Was stelle ich ein?

    Unter „Einkauf“ → „Bestellvorschlag“ wählst du die Reichweite: 2, 4, 8 oder 12 Wochen. Daneben steht „Saison aus dem Vorjahr berücksichtigen“: Damit gewichtet wawisys den Abverkauf mit der [saisonalen Nachfrage](/blog/saisonale-nachfrage) des Vorjahres. Lieferzeit, Einkaufspreis und Mindestmenge stehen beim Lieferanten, Mindestbestand und „Auffüllen bis“ im Lager beim Artikel. Ohne Lieferzeit rechnet wawisys so, als käme die Ware sofort. Jede Zeile nennt, woher die Menge kommt: verkauft, pro Woche, Abos, Lieferzeit und Bedarf; unter „Rechnung“ stehen alle Schritte mit Zahlen.

    Aus dem Vorschlag wird je Lieferant mit einem Tipp eine Bestellung, die du als PDF und per Mail an den Lieferanten schickst – wie im Beitrag zu [Einkauf und Wareneingang](/blog/einkauf-und-wareneingang). Sets und Abo-Boxen werden nicht eingekauft: Was sie verbrauchen, zählt als Abverkauf ihrer Inhalte. Bei Ware mit Charge begrenzt die Haltbarkeit die Menge – mehr dazu, wie du [MHD-Ware nachbestellen](/blog/mhd-ware-nachbestellen) kannst, ohne dass etwas abläuft.
  `,
  faq: [
    {
      q: "Brauche ich für den Bestellvorschlag noch einen Mindestbestand?",
      a: "Nicht unbedingt. Jeder Artikel mit mindestens 28 Tagen Verkaufsdaten oder mit Abo-Lieferungen kommt in den Bestellvorschlag. Ein Mindestbestand wirkt zusätzlich als Puffer; neue Artikel und Artikel ohne Verkäufe schlägt wawisys nur mit Mindestbestand vor.",
    },
    {
      q: "Zählen Abo-Lieferungen doppelt?",
      a: "Nein. Abo-Lieferungen kommen nur aus der Prognose der laufenden Abos, beim Abverkauf der letzten 90 Tage zählen sie nicht mit.",
    },
    {
      q: "Kann ich die vorgeschlagene Menge ändern?",
      a: "Ja. Im Bestellvorschlag steht die Menge in einem Feld, das du vor dem Anlegen der Bestellung änderst. Auch im Entwurf geht das noch.",
    },
  ],
  related: ["saisonale-nachfrage", "einkauf-und-wareneingang", "mhd-ware-nachbestellen"],
} satisfies BlogPost;
