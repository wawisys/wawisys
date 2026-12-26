import type { BlogPost } from "../types";

export default {
  slug: "lieferantenliste-importieren",
  title: "Lieferantenliste importieren: Stammdaten per Tabelle übernehmen",
  seoTitle: "Lieferantenliste importieren – mit wawisys",
  description:
    "Lieferantenliste importieren in wawisys: Name, E-Mail, Anschrift, Kundennummer und Lieferzeit aus CSV oder Excel – mit Probelauf, vorhandene werden ergänzt.",
  date: "2026-12-26",
  kind: "Neu",
  keywords: [
    "Lieferantenliste importieren",
    "Lieferanten Stammdaten importieren",
    "Lieferanten CSV",
    "Umzug",
  ],
  answer:
    "Eine Lieferantenliste importieren geht in wawisys unter „Einkauf“ → „Lieferanten“ → „Importieren“: CSV- oder Excel-Datei wählen, Spalten zuordnen, Probelauf. Neue Lieferanten werden angelegt, vorhandene mit gleichem Namen ergänzt – gefüllte Zellen ersetzen, leere lassen den alten Wert. Zeilen mit Fehlern werden ausgelassen und mit Grund genannt.",
  body: `
    Beim Umzug aus einer anderen Warenwirtschaft oder aus einer eigenen Tabelle hast du deine Lieferanten meist schon in einer Liste: mit Bestelladresse, Anschrift, Kundennummer und Lieferzeit. Statt jeden einzeln abzutippen, kannst du die ganze Lieferantenliste importieren.

    ## Wie kann ich eine Lieferantenliste importieren?

    1. Unter „Einkauf“ → „Lieferanten“ auf „Importieren“ tippen.
    2. Die CSV- oder Excel-Datei wählen, je Zeile ein Lieferant. Übliche Spaltennamen wie „Lieferant“, „E-Mail“, „Kundennummer“, „PLZ“, „Ort“, „Land“ oder „Lieferzeit“ ordnet wawisys selbst zu; den Rest wählst du aus.
    3. „Probelauf“ tippen: wawisys zeigt, welche Lieferanten neu angelegt und welche ergänzt werden – und welche Zeilen Fehler haben.
    4. „Lieferanten übernehmen“ tippen.

    Pflicht ist nur der Name. Das Land darf als Code (DE, AT) oder als Name (Deutschland, Österreich) dastehen, die Lieferzeit als „14“ oder „14 Tage“.

    ## Was passiert mit Lieferanten, die es schon gibt?

    Gleiche Namen in anderer Groß- und Kleinschreibung sind derselbe Lieferant; der Name bleibt in deiner bisherigen Schreibweise. Was in der Datei steht, ersetzt die alte Angabe, leere Zellen lassen sie stehen. So kannst du zum Beispiel mit einer Datei aus nur zwei Spalten – Lieferant und Lieferzeit – bei allen Lieferanten die Lieferzeit nachtragen. Die Lieferzeit nutzt der [Bestellvorschlag](/blog/bestellvorschlag-aus-abverkauf), um zu rechnen, wie lange der Bestand reichen muss.

    ## Was passiert mit fehlerhaften Zeilen?

    Eine ungültige E-Mail-Adresse, ein unbekanntes Land, eine Lieferzeit über 365 Tage oder ein doppelter Name in der Datei: Solche Zeilen lässt der Import aus, der Probelauf nennt sie mit Zeilennummer und Grund. Alle anderen Lieferanten werden übernommen. Danach die Zeilen korrigieren und dieselbe Datei noch einmal hochladen – angelegt wird dabei nichts doppelt.

    ## Und die Einkaufspreise?

    Artikelnummern beim Lieferanten, EK netto und Mindestmengen gehören zu den Artikeln. Sie kommen über den Artikel-Import, wie in [Lieferanten importieren](/blog/lieferanten-importieren) beschrieben. Am besten zuerst die Lieferantenliste importieren, dann die Artikel – dann haben die Lieferanten schon ihre Bestelladresse, und du kannst direkt [beim Lieferanten bestellen](/blog/einkauf-und-wareneingang).
  `,
  faq: [
    {
      q: "Welche Dateien kann ich für die Lieferantenliste nutzen?",
      a: "CSV mit Semikolon, Komma oder Tab und Excel-Dateien im Format XLSX, bis 2 MB und 5.000 Lieferanten je Datei.",
    },
    {
      q: "Werden Lieferanten gelöscht, die nicht in der Datei stehen?",
      a: "Nein. Der Import legt nur an und ergänzt; Lieferanten, die nicht in der Datei stehen, bleiben unverändert.",
    },
    {
      q: "Wer darf eine Lieferantenliste importieren?",
      a: "Wer den Einkauf bearbeiten darf, also Inhaber und Verwaltung; die anderen Rollen sehen den Knopf nicht.",
    },
  ],
  related: ["lieferanten-importieren", "einkauf-und-wareneingang", "shop-umzug"],
} satisfies BlogPost;
