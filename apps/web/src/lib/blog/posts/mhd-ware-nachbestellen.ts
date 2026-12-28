import type { BlogPost } from "../types";

export default {
  slug: "mhd-ware-nachbestellen",
  title: "MHD-Ware nachbestellen – nur so viel, wie vor dem Ablauf verkauft wird",
  seoTitle: "MHD-Ware nachbestellen ohne Überhang – wawisys",
  description:
    "MHD-Ware nachbestellen mit wawisys: Der Bestellvorschlag begrenzt die Menge auf das, was bis zum MHD verkauft wird, und zählt Angebotsverkäufe nicht mit.",
  date: "2026-12-28",
  kind: "Neu",
  keywords: ["MHD-Ware nachbestellen", "Meldebestand", "Haltbarkeit", "Bestellvorschlag"],
  answer:
    "Wer MHD-Ware nachbestellen will, braucht eine Obergrenze: Mehr als bis zum MHD verkauft wird, ist Verlust. Der Bestellvorschlag in wawisys rechnet bei Ware mit Charge aus Abverkauf und Haltbarkeit, wie viel vor dem Ablauf weggeht, und schlägt höchstens das vor. Verkäufe im MHD-Angebot zählen nicht zum Abverkauf, und jede Zeile zeigt ihre Rechnung.",
  body: `
    Der [Bestellvorschlag aus Abverkauf](/blog/bestellvorschlag-aus-abverkauf) rechnet, wann ein Artikel nachbestellt werden muss und wie viel. Bei Kaffee, Keksen oder Tee mit [Charge und MHD](/blog/chargen-und-mhd) reicht das nicht: Eine große Bestellung spart Versand, aber was nach dem MHD noch im Regal liegt, landet im Abverkauf mit Rabatt oder in der Tonne. Darum gibt es beim MHD-Ware nachbestellen jetzt eine Obergrenze.

    ## Wann schlägt wawisys vor, MHD-Ware nachzubestellen?

    Wie bisher, sobald Bestand plus Bestelltes nicht mehr bis zum Eintreffen der Ware reicht. Die Grenze dafür heißt Meldebestand: Abverkauf am Tag mal Lieferzeit, dazu Abo-Lieferungen und der Mindestbestand als Reserve. Ein Beispiel: 4 Packungen am Tag, 7 Tage Lieferzeit und 12 Packungen Reserve ergeben einen Meldebestand von 40. Bei 40 Packungen oder weniger steht der Artikel im Vorschlag.

    ## Wie viel MHD-Ware nachbestellen, ohne dass etwas abläuft?

    Bei Artikeln mit Chargenpflicht rechnet wawisys zusätzlich, was zwischen Eintreffen und MHD der neuen Ware verkauft wird: Abverkauf am Tag mal Haltbarkeit, plus Abo-Lieferungen in dieser Zeit. Davon geht ab, was beim Eintreffen noch im Lager liegt, denn das verkauft sich zuerst. Mehr schlägt wawisys nicht vor.

    Die Haltbarkeit trägst du beim Lieferanten am Artikel ein: „Haltbarkeit bei Lieferung (Tage)“, also wie viele Tage das MHD bei Lieferung meist noch hat. Bleibt das Feld leer, nimmt wawisys den Mittelwert aus den letzten fünf Wareneingängen. Gibt es beides nicht, bleibt es beim Vorschlag ohne Obergrenze.

    Verlangt der Lieferant eine Mindestmenge über der Grenze, bleibt die Mindestmenge stehen. Die Zeile ist dann markiert, und du entscheidest, ob sich die Bestellung lohnt.

    ## Was zählt nicht zum Abverkauf?

    Verkäufe aus dem [MHD-Wochenangebot](/blog/mhd-wochenangebot) zählen nicht mit. Sonst bestellte der Vorschlag genau die Ware nach, die du gerade mit Rabatt abverkaufst. Auch die Charge im laufenden Angebot zählt nicht zum Bestand. Die Zeile nennt, wie viele Angebotsverkäufe herausgerechnet wurden.

    Hat ein Artikel weniger als 28 Tage Verkaufsdaten, rechnet wawisys noch nicht mit dem Abverkauf. Ein paar Verkäufe in der ersten Woche sagen wenig. Dann zählen nur Mindestbestand und Abos, und die Zeile trägt den Hinweis „Wenig Verkaufsdaten“.

    ## Wie prüfe ich einen Vorschlag nach?

    Unter „Einkauf“ → „Bestellvorschlag“ hat jede Zeile den Punkt „Rechnung“: Abverkauf am Tag, Meldebestand, verfügbarer Bestand, Bedarf, MHD-Obergrenze und Mindestmenge, jeweils mit den Zahlen. Die Mengen kommen aus der Formel, nicht aus einer KI. Bestellt wird erst, wenn du die Bestellung anlegst und an den Lieferanten schickst, wie im Beitrag zu [Einkauf und Wareneingang](/blog/einkauf-und-wareneingang). Der Wareneingang legt die Charge mit MHD an, auch bei Teillieferungen. Liegt Ware trotzdem zu lange, helfen die [Preisvorschläge mit Mindestmarge](/blog/preisvorschlaege-mit-mindestmarge).
  `,
  faq: [
    {
      q: "Woher weiß wawisys, wie lange die MHD-Ware hält?",
      a: "Aus dem Feld „Haltbarkeit bei Lieferung (Tage)“ beim Lieferanten. Ist es leer, rechnet wawisys aus den letzten fünf Wareneingängen, wie viele Tage zwischen Eingang und MHD lagen. So lässt sich MHD-Ware nachbestellen, auch ohne die Angabe zu pflegen.",
    },
    {
      q: "Bestellt wawisys MHD-Ware von selbst nach?",
      a: "Nein. wawisys schlägt nur vor. Du änderst die Mengen und legst die Bestellung an, erst dann geht sie als PDF oder Mail an den Lieferanten.",
    },
    {
      q: "Was passiert bei Artikeln ohne Charge?",
      a: "Für sie gibt es keine MHD-Obergrenze. Der Bestellvorschlag rechnet wie bisher mit Abverkauf, Abos, Lieferzeit und Reichweite.",
    },
  ],
  related: ["bestellvorschlag-aus-abverkauf", "mhd-wochenangebot", "chargen-und-mhd"],
} satisfies BlogPost;
