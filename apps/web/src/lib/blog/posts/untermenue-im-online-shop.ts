import type { BlogPost } from "../types";

export default {
  slug: "untermenue-im-online-shop",
  title: "Untermenü im Online-Shop: auf einen Blick sehen, was wohin gehört",
  seoTitle: "Untermenü im Online-Shop anlegen – wawisys",
  description:
    "Untermenü im Online-Shop: Der Menü-Editor zeigt Positionen wie 1.1 und 1.2, rahmt Untermenüs ein und fügt neue Einträge direkt unter dem richtigen Punkt ein.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: [
    "untermenü im online-shop",
    "Shop-Menü bearbeiten",
    "Dropdown-Menü Shop",
    "Menü Marken Shop",
  ],
  answer:
    "Ein Untermenü im Online-Shop legst du unter „Menü“ in der Kopfzeile an: Bei „Eintrag hinzufügen“ unter „Einfügen in“ den Hauptpunkt wählen, dann Art und Ziel. Der Editor nummeriert alle Einträge wie im Shop (1, 1.1, 1.2), rahmt Untermenüs farbig ein und schreibt an jeden Eintrag, zu welchem Hauptpunkt er gehört.",
  body: `
    Bisher war ein Eintrag im Untermenü nur ein Stück eingerückt. Bei langen Menüs ließ sich schwer erkennen, was unter welchem Punkt steht. Jetzt zeigt der Menü-Editor jedes Untermenü im Online-Shop so geordnet, wie Kunden es sehen.

    ## Wie lege ich ein Untermenü im Online-Shop an?

    1. Unter „Menü“ die „Kopfzeile“ öffnen.
    2. Bei „Eintrag hinzufügen“ unter „Einfügen in“ den Hauptpunkt wählen, etwa „Untermenü von 3 Marken“.
    3. Art und Ziel wählen, zum Beispiel eine Seite oder Kategorie, und „Hinzufügen“ tippen.
    4. „Menü speichern“ tippen.

    Der neue Eintrag landet am Ende des Untermenüs. Mit den Pfeilen verschiebst du ihn, mit dem Pfeil nach links rückt er wieder auf die oberste Ebene.

    ## Was zeigt der Menü-Editor jetzt an?

    Jeder Eintrag hat seine Position: 1, 2, 3 für die oberste Ebene, 1.1 und 1.2 für das Untermenü. Untermenüs sind eingerückt, mit einer farbigen Linie am Rand und eigenem Hintergrund. Am Hauptpunkt steht, wie viele Einträge sein Untermenü hat, und jeder Untereintrag nennt seinen Hauptpunkt.

    ## Beispiel: alle Marken unter einem Punkt

    Lege eine [Inhaltsseite](/blog/inhaltsseiten-und-weiterleitungen) „Marken“ als Übersicht an und für jede Marke eine eigene Seite. Die Übersicht kommt als Hauptpunkt in die Kopfzeile, die Markenseiten kommen in ihr Untermenü. Ein Untermenü fasst bis zu 40 Einträge; ab neun zeigt der Shop sie in zwei Spalten. Wer seine Kategorien lieber gesammelt hat, findet das im Beitrag zur [Suche im Online-Shop](/blog/suche-im-online-shop).
  `,
  faq: [
    {
      q: "Wie viele Einträge passen in ein Untermenü im Online-Shop?",
      a: "Bis zu 40 Einträge je Untermenü, eine Ebene tief. Ab neun Einträgen zeigt der Shop das Untermenü am Rechner in zwei Spalten, auf dem Handy untereinander.",
    },
    {
      q: "Gibt es Untermenüs auch in der Fußzeile?",
      a: "Nein. Untermenüs gibt es nur in der Kopfzeile; die beiden Fußzeilen sind einfache Listen.",
    },
  ],
  related: ["inhaltsseiten-und-weiterleitungen", "suche-im-online-shop"],
} satisfies BlogPost;
