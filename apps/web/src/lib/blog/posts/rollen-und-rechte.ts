import type { BlogPost } from "../types";

export default {
  slug: "rollen-und-rechte",
  title: "Team einladen: Rollen und Rechte in der Warenwirtschaft",
  description:
    "Rollen und Rechte in wawisys: Mitarbeitende einladen und Rollen wie Lager, Versand, Buchhaltung oder Kundenservice vergeben – sie gelten auch über Claude.",
  date: "2026-12-14",
  kind: "Anleitung",
  keywords: [
    "Rollen und Rechte",
    "Team einladen",
    "Benutzerverwaltung Warenwirtschaft",
    "Mitarbeiter Zugang",
  ],
  answer:
    "Unter Einstellungen → „Team“ lädst du Mitarbeitende per E-Mail ein und vergibst Rollen und Rechte, z. B. Lager, Versand, Buchhaltung oder Kundenservice. Jede Rolle sieht nur die Bereiche, die sie braucht – im Admin, über die API und über Claude. Je nach Tarif sind 1, 2 oder 5 Nutzer möglich, und das Team verwaltet nur der Inhaber.",
  body: `
    Sobald mehr als eine Person im Shop arbeitet, stellt sich die Frage: Wer darf was? Die Aushilfe im Lager braucht keine Umsatzzahlen, die Buchhaltung keinen Zugriff auf das Shop-Design. Genau dafür gibt es in wawisys Rollen und Rechte.

    ## Wie lade ich jemanden ein?

    1. Unter Einstellungen → „Team“ bei „Person einladen“ die E-Mail-Adresse eintragen.
    2. Eine Rolle wählen, z. B. Lager, Versand, Buchhaltung oder Kundenservice.
    3. „Einladung schicken“ tippen – die Person bekommt einen Link per Mail.

    Ein Einladungslink gilt 7 Tage; eine neue Einladung an dieselbe Adresse ersetzt die alte.

    ## Welche Rollen und Rechte gibt es?

    Jede Rolle hat feste Rechte. Die Rolle Lager bucht Bestand und Wareneingänge, sieht aber keine Umsätze. Buchhaltung sieht Rechnungen und den [DATEV-Export](/blog/datev-export). Die Menüs zeigen nur, was die Rolle darf – und der Server prüft es bei jeder Aktion noch einmal. Auch [Claude](/blog/claude-verbinden) und API-Schlüssel haben nie mehr Rechte als die Person, die sie nutzt.

    ## Wie viele Nutzer kann ich anlegen?

    Start 1, Shop 2, Team 5 – offene Einladungen zählen mit. Die Tarife stehen auf der [Startseite](/#preise).

    ## Wie ändere oder entferne ich jemanden?

    Die Rolle in der Liste wählen und „Ändern“ tippen. „Zurückziehen“ macht eine offene Einladung ungültig, „Entfernen“ nimmt jemanden aus dem Team. Entfernen sperrt den Zugang sofort, auch über Claude. Der letzte Inhaber lässt sich nicht entfernen.

    ## Wer darf das Team verwalten?

    Nur der Inhaber. Er verbindet auch Zahlungsanbieter, eröffnet den Shop und verwaltet den Tarif – mehr dazu unter [Online-Shop eröffnen](/blog/shop-eroeffnen).
  `,
  faq: [
    {
      q: "Wie lange gilt eine Team-Einladung?",
      a: "Ein Einladungslink gilt 7 Tage. Eine neue Einladung an dieselbe Adresse ersetzt die alte.",
    },
    {
      q: "Wie viele Nutzer erlaubt wawisys?",
      a: "Im Tarif Start 1, im Tarif Shop 2 und im Tarif Team 5 Nutzer; offene Einladungen zählen mit.",
    },
    {
      q: "Gelten Rollen und Rechte auch für Claude?",
      a: "Ja. Claude handelt mit den Rechten der angemeldeten Person und sieht nur, was ihre Rolle sehen darf.",
    },
  ],
  related: ["claude-verbinden", "datev-export", "lager-und-mindestbestand"],
} satisfies BlogPost;
