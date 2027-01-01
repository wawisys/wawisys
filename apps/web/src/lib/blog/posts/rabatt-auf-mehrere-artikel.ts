import type { BlogPost } from "../types";

export default {
  slug: "rabatt-auf-mehrere-artikel",
  title: "Rabatt auf mehrere Artikel: eine Aktion für Kategorie, Marke oder Auswahl",
  seoTitle: "Rabatt auf mehrere Artikel im Online-Shop – wawisys",
  description:
    "Rabatt auf mehrere Artikel in einem Schritt: Kategorie, Marke oder Auswahl, mit Start und Ende, einem Banner, einer Mail und eigener Aktionsseite im Shop.",
  date: "2027-01-01",
  kind: "Neu",
  keywords: [
    "rabatt auf mehrere artikel",
    "Rabatt auf ganze Kategorie",
    "Rabattaktion Online-Shop",
    "Aktionsseite im Shop",
  ],
  answer:
    "Einen Rabatt auf mehrere Artikel legst du in wawisys jetzt in einem Schritt an: Du wählst eine Kategorie, eine Marke oder kreuzt Artikel in der Liste an, dazu Prozent, Start und Ende. Der Shop wirbt mit einem gemeinsamen Banner, zum Beispiel „20 % auf Kekse“, und führt zu einer Aktionsseite mit genau den reduzierten Artikeln. Danach gelten von selbst wieder die normalen Preise.",
  body: `
    Den befristeten Rabatt gab es bisher für einen einzelnen Artikel. Für „20 % auf alle Kekse“ hättest du ihn Artikel für Artikel anlegen müssen, und die Startseite hätte lauter einzelne Banner gezeigt. Jetzt geht ein Rabatt auf mehrere Artikel in einem Schritt, als gemeinsame Aktion.

    ## Wie lege ich einen Rabatt auf mehrere Artikel an?

    Öffne unter „Rabatte“ den Reiter „Rabattaktionen“, tippe „Neue Rabattaktion“ und geh zu „Rabattaktion auf mehrere Artikel“. Wähle eine Kategorie oder eine Marke, trag Rabatt, Start mit Uhrzeit und Ende ein und tippe „Aktion anlegen“. Für eine eigene Auswahl kreuzt du bis zu 100 Artikel in der Artikelliste an und tippst dort auf „Befristeter Rabatt“. Einen eigenen Namen wie „Winterlieblinge“ kannst du dazuschreiben, er steht dann im Banner. Termine funktionieren wie bei jedem Angebot, siehe [Rabattaktion planen](/blog/rabattaktion-planen).

    ## Welche Artikel sind dabei?

    Die Artikel stehen beim Anlegen fest. Was später in die Kategorie kommt, bleibt außen vor. Nicht dabei sind Artikel ohne Bestand, nur für Mitglieder, nur im Abo oder mit einem anderen offenen Angebot. wawisys nennt dir, wie viele aus welchem Grund fehlen, und prüft zum Start noch einmal.

    ## Was sehen Kunden im Shop?

    Die Startseite zeigt ein Banner für die ganze Aktion statt eines je Artikel. Es führt zur Aktionsseite: eine Liste mit genau den Artikeln, die gerade reduziert sind, mit Filter und Sortierung. An jedem Artikel stehen der Rabattpreis, „Angebot bis …“ und der niedrigste Preis der letzten 30 Tage. Von diesem Preis rechnet sich der Rabatt, für jede Variante einzeln. Die Regeln dazu erklärt der Beitrag zum [Streichpreis im Online-Shop](/blog/streichpreis-im-online-shop). Ist die [Angebotsmail](/blog/angebotsmail-ueber-eigenen-mailserver) eingeschaltet, geht eine Mail für die Aktion raus, mit einem Knopf zur Aktionsseite.

    ## Wie endet die Aktion?

    Um Mitternacht nach dem letzten Tag gelten überall wieder die normalen Preise, ohne Zutun. Früher geht es unter „Rabattaktionen“ mit „Aktion jetzt beenden“, das beendet alle Rabatte der Aktion auf einmal. Wer danach noch auf einen alten Link tippt, liest, dass die Aktion beendet ist.
  `,
  faq: [
    {
      q: "Kann ich den Rabatt auf mehrere Artikel auch für eine ganze Marke anlegen?",
      a: "Ja. Zur Auswahl stehen alle Marken, die bei deinen aktiven Artikeln eingetragen sind, und alle Kategorien mit aktiven Artikeln.",
    },
    {
      q: "Kommen neue Artikel automatisch in die laufende Aktion?",
      a: "Nein. Die Artikel stehen beim Anlegen fest. Für neue Artikel legst du einen eigenen befristeten Rabatt oder eine weitere Aktion an.",
    },
    {
      q: "Gilt die Rabattaktion auch auf eBay, Amazon und OTTO?",
      a: "Auf Wunsch ja. Unter Einstellungen → Marktplätze schaltest du es je Marktplatz ein, sonst bleibt dort der normale Preis. Google Shopping bekommt die Rabattpreise mit Zeitraum.",
    },
  ],
  related: [
    "rabatte-auf-marktplaetzen",
    "streichpreis-im-online-shop",
    "rabattaktion-planen",
    "sonderangebot-anlegen",
  ],
} satisfies BlogPost;
