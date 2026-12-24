import type { BlogPost } from "../types";

export default {
  slug: "lagerplaetze-verwalten",
  title: "Lagerplätze verwalten: Packliste und Wareneingang nach Platz sortiert",
  seoTitle: "Lagerplätze verwalten – mit wawisys",
  description:
    "Lagerplätze verwalten mit wawisys: Platz je Artikel und Lager eintragen, danach suchen, Packliste und Wareneingang laufen in einem Weg durchs Lager.",
  date: "2026-12-24",
  kind: "Neu",
  keywords: ["Lagerplätze verwalten", "Lagerplatz", "Lagerort", "Packliste", "Kommissionierung"],
  answer:
    "Lagerplätze verwalten heißt in wawisys: Du trägst je Artikel und Lager einen Platz ein, zum Beispiel „A-03-2“, im Lagerjournal oder per Import. Die Packliste sortiert danach, sodass du in einem Weg durchs Regal gehst, und auch der Wareneingang beim Einkauf steht in dieser Reihenfolge. Die Lagersuche findet Artikel über ihren Platz.",
  body: `
    Solange alles in ein Regal passt, weiß man, wo was liegt. Mit wachsendem Sortiment oder einer Aushilfe beim Packen kostet die Suche Zeit. Darum kannst du in wawisys jetzt Lagerplätze verwalten – ohne eigenes Lagerverwaltungssystem.

    ## Wie trage ich einen Lagerplatz ein?

    1. Unter „Lager“ den Artikel öffnen (Lagerjournal).
    2. Im Feld „Lagerplatz“ den Platz eintragen, zum Beispiel „A-03-2“ für Gang A, Regal 3, Fach 2. Gespeichert wird beim Verlassen des Feldes.
    3. Mit mehreren Lagern gibt es ein Feld je Lager.

    Für viele Artikel auf einmal gibt es beim Artikel-Import die Spalte „Lagerplatz“; sie gilt für das Standard-Lager. Ein leeres Feld entfernt den Platz.

    ## Was ändert sich beim Packen?

    Die [Packliste](/blog/lieferschein-und-packliste) sortiert jetzt nach Lagerplatz und zeigt ihn in einer eigenen Spalte. Artikel ohne Platz stehen am Ende, nach Artikelnummer. Liegt ein Artikel in mehreren Lagern, gilt der Platz in dem Lager, aus dem die Bestellung gebucht wurde.

    ## Wie helfen Lagerplätze beim Wareneingang?

    Beim [Wareneingang](/blog/einkauf-und-wareneingang) einer Einkaufsbestellung stehen die Positionen in der Reihenfolge der Plätze im Ziel-Lager, jeweils mit „Platz …“ davor. So räumst du die Lieferung in einem Gang ein. In der [Lagerübersicht](/blog/lager-und-mindestbestand) zeigt eine Spalte den Platz, und die Suche findet Artikel auch über ihren Lagerplatz.

    ## Muss ich alle Lagerplätze verwalten?

    Nein. Lagerplätze sind freiwillig; Artikel ohne Platz funktionieren wie bisher. Das Feld nimmt freien Text bis 40 Zeichen, du bestimmst das Schema selbst.
  `,
  faq: [
    {
      q: "Kann ich Lagerplätze verwalten, wenn ich mehrere Lager habe?",
      a: "Ja. Jeder Artikel hat je Lager einen eigenen Platz; Packliste und Wareneingang nehmen den Platz im jeweiligen Lager.",
    },
    {
      q: "Kann ich Lagerplätze per Import eintragen?",
      a: "Ja, über die Spalte „Lagerplatz“ beim Artikel-Import. Sie gilt für das Standard-Lager.",
    },
    {
      q: "Sehen Kunden den Lagerplatz?",
      a: "Nein. Der Platz steht nur in der Verwaltung, auf der Packliste und im Wareneingang, nicht auf dem Lieferschein.",
    },
  ],
  related: ["lieferschein-und-packliste", "einkauf-und-wareneingang", "chargen-und-mhd"],
} satisfies BlogPost;
