import type { BlogPost } from "../types";

export default {
  slug: "preisliste-importieren",
  title: "Preisliste importieren: Händlerpreise per Excel statt Artikel für Artikel",
  seoTitle: "Preisliste importieren für Händler – wawisys",
  description:
    "Preisliste importieren in wawisys: Händlerpreise und Staffeln je Kundengruppe als CSV oder Excel hochladen, vorher im Probelauf prüfen, auch per REST-API.",
  date: "2027-01-01",
  kind: "Neu",
  keywords: ["Preisliste importieren", "Händlerpreise", "Kundengruppen", "B2B-Preisliste"],
  answer:
    "Eine Preisliste importieren kannst du in wawisys für jede Kundengruppe einzeln. Lade auf der Seite der Gruppe die Vorlage mit allen Artikeln herunter, trage Gruppenpreise und Staffelpreise ein und lade die Datei als CSV oder Excel wieder hoch. Ein Probelauf zeigt Fehler, bevor etwas gespeichert wird. Leere Zellen lassen den bisherigen Preis stehen.",
  body: `
    Händler und Gastronomen bekommen oft eine eigene Preisliste. Sie liegt meist schon als Tabelle vor, und im Shop musste bisher trotzdem jeder Preis einzeln eingetippt werden. Bei zwanzig Artikeln geht das noch, bei fünfhundert nicht mehr. Jetzt lässt sich die Preisliste importieren, getrennt für jede Kundengruppe.

    ## Wie kann ich eine Preisliste importieren?

    1. Unter Kunden → Gruppen die Gruppe öffnen, zum Beispiel „Händler“.
    2. „Preisliste herunterladen“ tippen. Die CSV-Datei enthält alle Varianten mit Artikelnummer, normalem Preis und den bisherigen Preisen der Gruppe.
    3. Die Spalten „Gruppenpreis“ und „Staffelpreise“ ausfüllen und speichern.
    4. „Preisliste importieren“ tippen, Datei wählen und den Probelauf ansehen.
    5. Mit „Zeilen übernehmen“ bestätigen.

    Du kannst auch eine eigene Tabelle nehmen. Nötig sind nur eine Spalte mit der Artikelnummer und eine mit dem Preis oder der Staffel. Welche Spalte was bedeutet, wählst du vor dem Probelauf aus.

    ## Was passiert mit leeren Zellen?

    Nichts. Eine leere Zelle und ein Artikel, der in der Datei fehlt, behalten ihren bisherigen Preis. Du kannst also auch nur die zehn Artikel hochladen, die sich geändert haben. Soll ein Gruppenpreis weg, schreibst du „keiner“ in die Zelle, bei der Staffel „keine“.

    Zeilen mit Fehlern nennt der Probelauf mit Zeilennummer, etwa eine unbekannte Artikelnummer. Sie werden ausgelassen, alle anderen übernommen. Liegt ein Gruppenpreis nicht unter dem normalen Preis, weist der Probelauf ebenfalls darauf hin: Der Kunde zahlt dann den normalen Preis.

    ## Händlerpreise netto und Staffeln

    Zeigt die Gruppe Preise netto, stehen auch in der Datei Nettopreise. wawisys rechnet die Mehrwertsteuer des Artikels dazu. Wie du eine Gruppe mit Nettopreisen einrichtest, steht im Beitrag [B2B-Preise im Online-Shop](/blog/b2b-preise-im-online-shop).

    Staffeln schreibst du in eine Zelle, zum Beispiel „ab 10: 8,50; ab 50: 7,90“. Solche [festen Staffelpreise](/blog/feste-staffelpreise) gelten für die Variante in dieser Zeile. Prozente wie „ab 10: 5 %“ gelten für den ganzen Artikel. Ist die Zelle gefüllt, ersetzt sie die bisherige Staffel dieser Gruppe. Staffeln für alle Kunden bleiben, wie sie sind.

    ## Geht das auch automatisch?

    Ja, über die REST-API. Damit kann ein anderes Programm Kundengruppen anlegen, ihre Preise je Artikelnummer setzen und Kunden einer Gruppe zuordnen. Ein Aufruf ändert bis zu 1.000 Artikelnummern. Enthält er einen Fehler, wird nichts gespeichert. Beträge sind dort immer brutto in Cent. Der API-Schlüssel braucht die Rechte für Kunden, denn Händlerpreise sind vertraulich.
  `,
  faq: [
    {
      q: "Welche Dateien kann ich beim Preisliste importieren verwenden?",
      a: "CSV-Dateien und Excel-Dateien im Format .xlsx bis 2 MB, mit höchstens 5.000 ausgefüllten Zeilen. Längere Listen teilst du auf mehrere Dateien auf.",
    },
    {
      q: "Ändert der Import auch die normalen Preise im Shop?",
      a: "Nein. Die Preisliste ändert nur die Preise und Staffeln der gewählten Kundengruppe. Die Spalte mit dem normalen Preis dient zum Vergleich und wird nicht eingelesen.",
    },
    {
      q: "Sehen andere Kunden die Händlerpreise?",
      a: "Nein. Gruppenpreise sieht nur, wer der Gruppe zugeordnet und im Shop unter „Mein Konto“ angemeldet ist.",
    },
  ],
  related: ["b2b-preise-im-online-shop", "feste-staffelpreise", "staffelpreise-im-online-shop"],
} satisfies BlogPost;
