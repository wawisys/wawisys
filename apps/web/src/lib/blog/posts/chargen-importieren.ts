import type { BlogPost } from "../types";

export default {
  slug: "chargen-importieren",
  title: "Chargen importieren: Bestand mit Charge und MHD per Tabelle übernehmen",
  seoTitle: "Chargen importieren – mit wawisys",
  description:
    "Chargen importieren in wawisys: Charge, MHD und Bestand als Spalten im Artikel-Import, je Charge eine Zeile – die Chargenpflicht ist danach an.",
  date: "2026-12-26",
  kind: "Neu",
  keywords: ["Chargen importieren", "MHD importieren", "Bestand importieren", "Umzug"],
  answer:
    "Chargen importieren geht in wawisys über den Artikel-Import: Ordne die Spalten Charge und MHD zu und schreib je Charge eine Zeile mit ihrem Bestand – dieselbe Artikelnummer darf dafür mehrfach stehen. wawisys bucht den Bestand jeder Charge ins Standard-Lager und schaltet die Chargenpflicht ein.",
  body: `
    Wer Lebensmittel, Kosmetik oder Tierfutter verkauft und aus einer anderen Warenwirtschaft umzieht, hat den Bestand meist schon nach Charge und MHD aufgeteilt. Statt jede Charge im Lager einzeln zu buchen, kannst du die Chargen importieren.

    ## Wie kann ich Chargen importieren?

    1. Unter „Artikel“ auf „Import“ tippen und die CSV- oder Excel-Datei hochladen.
    2. Bei „1. Spalten zuordnen“ „Charge“, „MHD“ und „Bestand“ zuordnen. Übliche Namen wie „Charge“, „Los“, „Lot“, „MHD“ oder „Mindesthaltbarkeit“ erkennt wawisys von selbst.
    3. „Probelauf“ tippen und die Fehler ansehen, dann „3. Import starten“.

    Hat ein Artikel mehrere Chargen, steht er mehrmals in der Datei – je Charge eine Zeile mit derselben Artikelnummer. In den weiteren Zeilen zählen nur Charge, MHD und Bestand, der Rest darf leer bleiben. Das MHD schreibst du als 31.12.2027, „12/2027“ gilt als Monatsende.

    ## Was bedeutet der Bestand in einer Zeile mit Charge?

    Er ist der Bestand dieser Charge im Standard-Lager. wawisys bucht den Unterschied als Korrektur ins Lagerjournal. Ein zweiter Import mit neuen Zahlen setzt die Chargen also auf den neuen Stand, statt doppelt zu buchen. Chargen, die nicht in der Datei stehen, und Bestand ohne Charge bleiben, wie sie sind.

    ## Was gilt nach dem Import für die Chargen?

    Gibt es eine Charge schon mit einem anderen MHD, lehnt der Import den Artikel ab – so schleicht sich kein Tippfehler ein. Nach dem Import ist die Chargenpflicht an, und wawisys verkauft wie gewohnt die früheste MHD zuerst. Alles Weitere zu [Chargen und MHD](/blog/chargen-und-mhd) und zum [Rückruf einer Charge](/blog/rueckruf-einer-charge) steht in den eigenen Beiträgen.
  `,
  faq: [
    {
      q: "Kann ich beim Chargen importieren auch Lieferanten mitnehmen?",
      a: "Ja. In derselben Datei kannst du zusätzlich Lieferant und Einkaufspreis zuordnen – das steht im Beitrag zum Lieferanten-Import.",
    },
    {
      q: "Was passiert mit einer Charge, die nicht mehr in der Datei steht?",
      a: "Nichts. Sie bleibt mit ihrem Bestand im Lager; ausbuchen kannst du sie unter Lager → MHD.",
    },
    {
      q: "Muss ich die Chargenpflicht vorher einschalten?",
      a: "Nein. Hat ein Artikel in der Datei eine Charge, schaltet der Import die Chargenpflicht selbst ein.",
    },
  ],
  related: ["chargen-und-mhd", "lieferanten-importieren", "shop-umzug"],
} satisfies BlogPost;
