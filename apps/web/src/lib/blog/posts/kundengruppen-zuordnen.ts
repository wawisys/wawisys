import type { BlogPost } from "../types";

export default {
  slug: "kundengruppen-zuordnen",
  title: "Kundengruppen zuordnen: viele Händler auf einmal per Datei oder mit Claude",
  seoTitle: "Kundengruppen zuordnen per Excel – wawisys",
  description:
    "Kundengruppen zuordnen in wawisys: viele Kunden auf einmal per CSV oder Excel in die richtige Gruppe bringen, vorher im Probelauf prüfen oder Claude bitten.",
  date: "2027-01-01",
  kind: "Neu",
  keywords: ["Kundengruppen zuordnen", "Kundengruppen", "Händlerpreise", "B2B-Kunden"],
  answer:
    "Kundengruppen zuordnen kannst du in wawisys für viele Kunden auf einmal. Lade unter Kunden → Gruppen eine CSV- oder Excel-Datei mit Kundennummer oder E-Mail und dem Namen der Gruppe hoch. Ein Probelauf zeigt Fehler, bevor etwas gespeichert wird. Leere Zellen ändern nichts. Einzelne Kunden ordnest du direkt beim Kunden zu oder bittest Claude darum.",
  body: `
    Händlerpreise wirken erst, wenn die richtigen Kunden in der richtigen Gruppe sind. Bei fünf Händlern ist das schnell angeklickt. Wer mit zweihundert Geschäftskunden umzieht, möchte die Kundengruppen zuordnen, ohne jeden Kunden einzeln zu öffnen. Das geht jetzt mit einer Tabelle.

    ## Wie kann ich Kundengruppen zuordnen?

    1. Unter Kunden → Gruppen die Gruppen anlegen, zum Beispiel „Händler“ und „Gastro“.
    2. „Zuordnung importieren“ tippen und dort „Kunden exportieren“ wählen. Die Datei enthält alle Kunden und am Ende die Spalte „Kundengruppe“.
    3. In dieser Spalte den Namen der Gruppe eintragen und die Datei speichern.
    4. Die Datei hochladen und den Probelauf ansehen.
    5. Mit „Zeilen übernehmen“ bestätigen.

    Eine eigene Tabelle geht auch. Nötig sind die Kundennummer aus wawisys oder die E-Mail-Adresse und der Name der Gruppe. Den Kundenexport darf nur laden, wer das Recht dafür hat, denn er enthält persönliche Daten.

    ## Was ändert die Datei und was nicht?

    Nur die Zuordnung. Namen, Adressen und Notizen liest wawisys nicht ein, und neue Kunden oder Gruppen entstehen dabei nicht. Eine leere Zelle lässt den Kunden, wo er ist. Mit „keine“ nimmst du ihn aus seiner Gruppe.

    Stehen Kundennummer und E-Mail in einer Zeile, müssen beide zum selben Kunden gehören. So landet niemand in der falschen Gruppe, wenn die Nummern aus einem anderen Programm stammen. Zeilen mit Fehlern nennt der Probelauf mit Zeilennummer und lässt sie aus.

    ## Kann Claude Kundengruppen zuordnen?

    Ja, wenn du [Claude verbunden](/blog/claude-verbinden) hast. Du schreibst zum Beispiel „Nimm die Kunden 10023 und 10031 in die Gruppe Händler auf“. Claude kann auch Gruppen anlegen und ihre Preise je Artikelnummer lesen und setzen. Vor Änderungen soll Claude sich mit dir abstimmen. Löschen lässt sich eine Gruppe nur in der Verwaltung.

    Die Werkzeuge für Gruppen geben keine Namen oder Adressen deiner Kunden heraus, nur Anzahlen.

    ## Ab wann gelten die Händlerpreise?

    Sofort nach der Zuordnung, sobald der Kunde im Shop unter „Mein Konto“ angemeldet ist. Dafür braucht er eine E-Mail-Adresse. Fehlt sie, weist der Probelauf darauf hin. Wie du die Preise selbst festlegst, steht unter [B2B-Preise im Online-Shop](/blog/b2b-preise-im-online-shop) und [Preisliste importieren](/blog/preisliste-importieren).
  `,
  faq: [
    {
      q: "Kann ich Kundengruppen zuordnen, ohne die Kundennummern zu kennen?",
      a: "Ja. Die E-Mail-Adresse reicht. Sie muss die Adresse sein, die beim Kunden in wawisys steht.",
    },
    {
      q: "Kann ein Kunde in mehreren Gruppen sein?",
      a: "Nein. Ein Kunde hat höchstens eine Gruppe. Eine neue Zuordnung ersetzt die bisherige.",
    },
    {
      q: "Wie viele Kunden passen in eine Datei?",
      a: "Bis zu 10.000 ausgefüllte Zeilen und 2 MB, als CSV oder als Excel-Datei im Format .xlsx.",
    },
  ],
  related: ["b2b-preise-im-online-shop", "preisliste-importieren", "claude-verbinden"],
} satisfies BlogPost;
