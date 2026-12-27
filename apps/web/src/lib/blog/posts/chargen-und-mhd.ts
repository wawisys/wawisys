import type { BlogPost } from "../types";

export default {
  slug: "chargen-und-mhd",
  title: "Chargen und MHD verwalten: Rückverfolgung und Warnung vor dem Ablauf",
  seoTitle: "Chargen und MHD verwalten – mit wawisys",
  description:
    "Chargen und MHD in wawisys: Wareneingang mit Charge und Haltbarkeit, Verkauf nach frühestem MHD, Rückverfolgung je Charge, abgelaufene Ware nicht im Shop.",
  date: "2026-12-24",
  kind: "Neu",
  keywords: [
    "Chargen und MHD",
    "Chargenverwaltung",
    "Mindesthaltbarkeitsdatum",
    "Rückverfolgung",
    "FEFO",
  ],
  answer:
    "Chargen und MHD erfasst wawisys je Artikel mit Chargenpflicht: Jeder Wareneingang bekommt eine Chargennummer und ein Mindesthaltbarkeitsdatum. Verkäufe nehmen immer die Charge mit dem frühesten MHD, abgelaufene Chargen verkauft der Shop nicht mehr. Packliste und Lieferschein nennen die Charge, und je Charge siehst du, welche Bestellungen sie bekommen haben.",
  body: `
    Wer Kaffee, Tee, Gewürze oder Kosmetik verkauft, muss wissen, welche Ware wie lange haltbar ist – und im Ernstfall, wer eine bestimmte Lieferung bekommen hat. Mit wawisys verwaltest du Chargen und MHD direkt im Lager, ohne Tabelle nebenher.

    ## Wie schalte ich Chargen und MHD für einen Artikel ein?

    1. Unter „Lager“ den Artikel öffnen und „Chargenpflicht“ anhaken.
    2. Ab jetzt fragt jeder Wareneingang nach Charge und MHD – beim Buchen im Lager ebenso wie beim [Wareneingang einer Einkaufsbestellung](/blog/einkauf-und-wareneingang).
    3. Das MHD gibst du als Datum ein, zum Beispiel 31.12.2027; „12/2027“ gilt als Monatsende.

    Bestand von vorher steht als „ohne Charge“ da und wird zuletzt verkauft. Ziehst du aus einer anderen Warenwirtschaft um, kannst du die [Chargen importieren](/blog/chargen-importieren). Dieselbe Chargennummer mit einem anderen MHD lehnt wawisys ab, damit sich keine Tippfehler einschleichen.

    ## Welche Charge wird zuerst verkauft?

    Immer die mit dem frühesten MHD (first expired, first out). Das gilt für Bestellungen im Shop, für [Sets](/blog/sets-und-stuecklisten), für Abo-Lieferungen und für Umbuchungen in ein anderes Lager; Chargen ohne MHD kommen danach. Beim Schwund kannst du eine bestimmte Charge wählen. Ein Storno oder eine [Rücksendung](/blog/gutschrift-bei-ruecksendung) geht in dieselbe Charge zurück.

    Die [Packliste und der Lieferschein](/blog/lieferschein-und-packliste) nennen zu jedem Artikel Charge und MHD, so greifst du beim Packen gleich die richtige Ware. Bei mehreren Shop-Lagern nimmt wawisys die früheste Charge über alle Lager; für Lebensmittel zeigt der Shop auch den [Grundpreis im Onlineshop](/blog/grundpreis-im-onlineshop). Charge mit kurzem MHD? Mit einem [Angebot je Charge](/blog/mhd-ware-verkaufen) geht sie günstiger raus, ohne dass die frische Ware billiger wird.

    ## Was passiert, wenn das MHD abläuft?

    Ab dem Tag nach dem MHD zählt die Charge nicht mehr zum Bestand im Shop und wird nicht mehr verkauft. Unter Lager → „MHD“ siehst du, was abgelaufen ist oder in den nächsten 30 Tagen abläuft. Abgelaufene Ware buchst du dort mit einem Tipp als Schwund aus.

    ## Wie funktioniert die Rückverfolgung bei Chargen und MHD?

    Auf jeder Charge steht, welche Bestellungen Ware daraus bekommen haben – mit Kunde, E-Mail-Adresse und Menge, abzüglich Storno und Rücksendung. Muss ein Lieferant eine Charge zurückrufen, weißt du sofort, wen du anschreiben musst – und schickst den [Rückruf einer Charge](/blog/rueckruf-einer-charge) gleich als Mail an alle Käufer.
  `,
  faq: [
    {
      q: "Muss ich Chargen und MHD für alle Artikel erfassen?",
      a: "Nein. Die Chargenpflicht schaltest du je Artikel ein; alle anderen Artikel funktionieren wie bisher.",
    },
    {
      q: "Verkauft der Shop abgelaufene Ware?",
      a: "Nein. Ab dem Tag nach dem MHD zählt die Charge nicht mehr im Shop-Bestand. Sie bleibt im Lager, bis du sie ausbuchst.",
    },
    {
      q: "Kann ich ein falsch eingetipptes MHD korrigieren?",
      a: "Ja, auf der Seite der Charge. Der Bestand im Shop passt sich sofort an.",
    },
  ],
  related: [
    "rueckruf-einer-charge",
    "chargen-importieren",
    "lagerplaetze-verwalten",
    "einkauf-und-wareneingang",
    "lieferschein-und-packliste",
  ],
} satisfies BlogPost;
