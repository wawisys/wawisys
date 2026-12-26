import type { BlogPost } from "../types";

export default {
  slug: "lieferanten-importieren",
  title: "Lieferanten importieren: Einkaufspreise per Tabelle übernehmen",
  seoTitle: "Lieferanten importieren – mit wawisys",
  description:
    "Lieferanten importieren in wawisys: Lieferant, Artikelnummer, EK netto und Mindestmenge als Spalten im Artikel-Import – fehlende Lieferanten werden angelegt.",
  date: "2026-12-26",
  kind: "Neu",
  keywords: ["Lieferanten importieren", "Einkaufspreise importieren", "EK importieren", "Umzug"],
  answer:
    "Lieferanten importieren geht in wawisys über den Artikel-Import: Ordne die Spalten Lieferant, Lieferanten-Art.-Nr., EK netto, Mindestbestellmenge und Hauptlieferant zu. Fehlende Lieferanten legt wawisys an, der Probelauf nennt sie vorher. Bestehende Einkaufsdaten werden überschrieben; leere Zellen lassen den alten Wert stehen.",
  body: `
    Wer von einer anderen Warenwirtschaft oder einer Tabelle umzieht, hat Lieferanten und Einkaufspreise meist schon je Artikel in einer Liste. Statt jeden Artikel einzeln zuzuordnen, kannst du die Lieferanten importieren – im selben Schritt wie die Artikel.

    ## Wie kann ich Lieferanten importieren?

    1. Unter „Artikel“ auf „Import“ tippen und die CSV- oder Excel-Datei hochladen.
    2. Bei „1. Spalten zuordnen“ die Spalten „Lieferant“, „Lieferanten-Art.-Nr.“, „EK netto“, „Mindestbestellmenge“ und „Hauptlieferant“ zuordnen. Übliche Spaltennamen wie „Lieferant“, „EK“, „Einkaufspreis“ oder „VPE“ erkennt wawisys von selbst.
    3. „Probelauf“ tippen: wawisys zeigt, welche Lieferanten neu angelegt werden, und welche Zeilen Fehler haben.
    4. „3. Import starten“ tippen.

    Gleiche Namen in anderer Groß- und Kleinschreibung sind derselbe Lieferant. Einen EK mit vier Nachkommastellen, etwa 0,4535, rundet wawisys auf Cent.

    ## Was passiert mit vorhandenen Einkaufspreisen?

    Steht ein Artikel schon beim selben Lieferanten, überschreibt der Import Artikelnummer, EK und Mindestmenge mit den Werten aus der Datei. Leere Zellen lassen den alten Wert stehen. Jede Änderung am EK landet in der Preishistorie, so bleibt der [Lagerwert zum Stichtag](/blog/lagerwert-zum-stichtag) für frühere Tage richtig.

    Ist ein Artikel bei mehreren Lieferanten, legt „Hauptlieferant“ mit ja fest, bei wem er im [Bestellvorschlag](/blog/bestellvorschlag-aus-abverkauf) landet. Der einzige Lieferant eines Artikels ist immer Hauptlieferant.

    ## Was muss ich nach dem Import noch eintragen?

    Neu angelegte Lieferanten haben nur ihren Namen. E-Mail für Bestellungen, Anschrift, Kundennummer und Lieferzeit trägst du unter „Einkauf“ → „Lieferanten“ nach – einzeln oder für alle auf einmal, wenn du die [Lieferantenliste importierst](/blog/lieferantenliste-importieren). Dann kannst du dort direkt [beim Lieferanten bestellen](/blog/einkauf-und-wareneingang).
  `,
  faq: [
    {
      q: "Brauche ich für den Lieferanten-Import eine eigene Datei?",
      a: "Für Einkaufspreise nein: Die Lieferanten-Spalten gehören zum Artikel-Import, eine Zeile je Artikel und Lieferant reicht. Stammdaten wie Anschrift kommen über die Lieferantenliste.",
    },
    {
      q: "Was passiert mit einer Zeile, die einen EK, aber keinen Lieferanten hat?",
      a: "Sie wird als Fehler gemeldet, weil ein Einkaufspreis immer zu einem Lieferanten gehört; der Artikel wird dann nicht importiert.",
    },
    {
      q: "Wer darf Lieferanten importieren?",
      a: "Wer Artikel importieren und den Einkauf bearbeiten darf, zum Beispiel Inhaber und Verwaltung.",
    },
  ],
  related: ["lieferantenliste-importieren", "einkauf-und-wareneingang", "lagerwert-zum-stichtag"],
} satisfies BlogPost;
