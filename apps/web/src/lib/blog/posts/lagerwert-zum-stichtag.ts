import type { BlogPost } from "../types";

export default {
  slug: "lagerwert-zum-stichtag",
  title: "Lagerwert zum Stichtag: mit dem Einkaufspreis, der an dem Tag galt",
  seoTitle: "Lagerwert zum Stichtag – mit wawisys",
  description:
    "Lagerwert zum Stichtag in wawisys: Bestand aus dem Lagerjournal, bewertet mit dem Einkaufspreis, der an dem Tag galt – als CSV und PDF für die Inventur.",
  date: "2026-12-26",
  kind: "Neu",
  keywords: ["Lagerwert zum Stichtag", "Inventur", "Einkaufspreis", "Preishistorie"],
  answer:
    "Den Lagerwert zum Stichtag rechnet wawisys aus dem Lagerjournal: Bestand je Artikel und Lager am Ende des Tages, bewertet mit dem Einkaufspreis netto, der an diesem Tag galt. Ändert sich der Preis beim Lieferanten danach, bleibt der Wert für den 31.12. gleich. CSV und PDF gehen an den Steuerberater.",
  body: `
    Zur Inventur will der Steuerberater wissen, was am 31.12. im Lager lag und was es wert war. Bisher hat wawisys den Bestand zwar für jeden Tag zurückgerechnet, aber mit dem Einkaufspreis von heute bewertet. Erhöht ein Lieferant im Januar die Preise, hätte sich damit auch der Wert vom 31.12. verändert.

    ## Wie rechnet wawisys den Lagerwert zum Stichtag?

    1. Unter Einkauf → Lagerwert einen Tag wählen, zum Beispiel den 31.12.
    2. wawisys rechnet den Bestand am Ende dieses Tages aus dem Lagerjournal zurück, je Artikel und Lager.
    3. Jede Position bekommt den Einkaufspreis netto, der an diesem Tag galt: vom Hauptlieferanten, sonst vom letzten Wareneingang, sonst vom günstigsten Lieferanten.

    Den Lagerwert zum Stichtag lädst du als CSV oder PDF herunter. Wie bisher zählen auch Lager, die nicht im Shop verkaufen, und abgelaufene [Chargen](/blog/chargen-und-mhd) mit.

    ## Woher kennt wawisys den Preis von damals?

    Seit dem 26.12.2026 hält wawisys jede Änderung am Einkaufspreis und am Hauptlieferanten fest – mit Datum, nicht änderbar. Trägst du bei einem [Lieferanten](/blog/einkauf-und-wareneingang) einen neuen Preis ein, gilt er ab diesem Moment; ältere Stichtage behalten den alten.

    ## Was gilt für Tage vor dem 26.12.2026?

    Für diese Tage gibt es noch keine festgehaltenen Preise. wawisys nimmt dann den Preis des letzten Wareneingangs vor dem Stichtag und, wenn es keinen gibt, den frühesten bekannten Preis. Solche Positionen sind auf der Seite, in der CSV und im PDF als „geschätzt“ markiert, damit dein Steuerberater sie erkennt.
  `,
  faq: [
    {
      q: "Ändert sich der Lagerwert zum Stichtag, wenn ich später Preise anpasse?",
      a: "Nein. Für jeden Tag gilt der Einkaufspreis, der damals eingetragen war; neue Preise wirken erst ab ihrer Eingabe.",
    },
    {
      q: "Was bedeutet „geschätzt“ beim Einkaufspreis?",
      a: "Der Stichtag liegt vor dem Beginn der Preishistorie; der Preis stammt aus dem letzten Wareneingang davor oder ist der früheste bekannte.",
    },
    {
      q: "Wie werden Sets im Lagerwert bewertet?",
      a: "Mit der Summe der Einkaufspreise ihrer Inhalte, ebenfalls zum Stand des Stichtags.",
    },
  ],
  related: ["marge-berechnen", "einkauf-und-wareneingang", "datev-export"],
} satisfies BlogPost;
