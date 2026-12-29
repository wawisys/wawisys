import type { BlogPost } from "../types";

export default {
  slug: "produkt-url-aendern",
  title: "Produkt-URL ändern: eigene Artikeladressen mit Weiterleitung",
  seoTitle: "Produkt-URL ändern ohne tote Links",
  description:
    "Produkt-URL ändern in wawisys: Du wählst die Adresse eines Artikels selbst, bis zu 80 Zeichen lang. Die alte Adresse leitet automatisch auf die neue weiter.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: ["Produkt-URL ändern", "Artikeladresse", "sprechende URLs", "Slug im Online-Shop"],
  answer:
    "Eine Produkt-URL ändern kannst du in wawisys direkt am Artikel: Trag im Feld „Adresse im Shop“ den Teil hinter /produkt/ ein und speichere. Erlaubt sind bis zu 80 Zeichen aus a–z, 0–9 und Bindestrichen. Die bisherige Adresse leitet danach dauerhaft auf die neue weiter.",
  body: `
    Bisher entstand die Adresse eines Artikels immer aus dem Titel und endete nach 40 Zeichen. Bei Namen wie „Messer passend für Gardena Sileno City“ fiel damit oft genau der Teil weg, nach dem Kunden suchen. Jetzt ist Platz für 80 Zeichen, und du kannst die Produkt-URL ändern, wann immer du willst.

    ## Wie kann ich eine Produkt-URL ändern?

    1. Den Artikel unter „Artikel“ öffnen.
    2. Bei „Adresse im Shop“ den Teil hinter /produkt/ eintragen, z. B. messer-gardena-sileno-city.
    3. „Speichern“ tippen.

    Bei einem neuen Artikel darf das Feld leer bleiben, dann entsteht die Adresse aus dem Titel. Änderst du später nur den Titel, bleibt die Adresse, wie sie ist.

    ## Was passiert mit der alten Adresse?

    Sie leitet dauerhaft auf die neue weiter. Links aus Mails, Lesezeichen und Suchmaschinen funktionieren also weiter. Ziehst du einen Artikel mehrmals um, führt jede frühere Adresse direkt zur aktuellen. Mehr dazu steht unter [Inhaltsseiten und Weiterleitungen](/blog/inhaltsseiten-und-weiterleitungen).

    ## Geht das auch für viele Artikel auf einmal?

    Ja. Der Artikel-Import kennt die Spalte „Adresse im Shop“. Leere Zellen lassen die Adresse stehen, der Probelauf meldet ungültige und doppelte Adressen in der Datei. Auch über die API und über [Claude](/blog/claude-verbinden) lässt sich die Adresse setzen.
  `,
  faq: [
    {
      q: "Was passiert, wenn die Adresse schon vergeben ist?",
      a: "Beim Speichern erscheint eine Meldung am Feld, und nichts wird geändert. Jede Adresse gibt es im Shop nur einmal.",
    },
    {
      q: "Ändern sich meine bestehenden Artikeladressen?",
      a: "Nein. Eine Produkt-URL ändern nur du selbst, eine Import-Datei oder ein verbundenes Programm. Vorhandene Adressen bleiben bestehen.",
    },
  ],
  related: ["inhaltsseiten-und-weiterleitungen", "suche-im-online-shop", "seo-im-online-shop"],
} satisfies BlogPost;
