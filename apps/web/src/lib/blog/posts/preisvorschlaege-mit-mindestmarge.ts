import type { BlogPost } from "../types";

export default {
  slug: "preisvorschlaege-mit-mindestmarge",
  title: "Preisvorschläge mit Mindestmarge – Ladenhüter senken, Renner anheben",
  seoTitle: "Preisvorschläge mit Mindestmarge – wawisys",
  description:
    "Preisvorschläge in wawisys: aus Abverkauf, Bestand und Einkaufspreis, nie unter der Mindestmarge, höchstens 10 % je Schritt, mit Freigabe und Rückgängig.",
  date: "2026-12-28",
  kind: "Neu",
  keywords: ["Preisvorschläge", "Mindestmarge", "Preisanpassung", "Ladenhüter"],
  answer:
    "Preisvorschläge in wawisys entstehen aus Abverkauf, Bestand und Einkaufspreis. Reicht der Bestand sehr lange, schlägt wawisys einen etwas niedrigeren Preis vor; ist ein Artikel knapp und gefragt, einen höheren. Jeder Vorschlag hält die Mindestmarge, ändert höchstens 10 % auf einmal und zeigt seine Rechnung. Übernommen wird nur, was du freigibst, und jede Änderung lässt sich mit einem Klick zurücknehmen.",
  body: `
    Viele Preise werden einmal festgelegt und dann vergessen. Ein Artikel, der seit Monaten im Regal steht, bindet Geld. Ein anderer ist ständig ausverkauft und hätte ein paar Cent mehr vertragen. Mit den Preisvorschlägen schaut wawisys regelmäßig auf beides, und du entscheidest.

    ## Wann macht wawisys Preisvorschläge?

    wawisys schaut auf den Abverkauf der letzten 90 Tage, den Bestand und die Lieferzeit deines Hauptlieferanten. Verkäufe im [MHD-Wochenangebot](/blog/mhd-wochenangebot) und Abo-Lieferungen zählen nicht mit.

    - **Senken:** Reicht der Bestand länger als 90 Tage oder wurde 60 Tage nichts verkauft, schlägt wawisys 5 % weniger vor.
    - **Erhöhen:** Reicht der Bestand kürzer als Lieferzeit plus 14 Tage und gab es mindestens 10 Verkäufe, schlägt wawisys 5 % mehr vor.
    - **Marge sichern:** Liegt ein Preis unter der Mindestmarge, zum Beispiel nach einer Preiserhöhung beim Lieferanten, geht der Vorschlag nach oben.

    Alle Werte stellst du ein, als Standard für alle Artikel und abweichend je Kategorie. So bekommt Tee eine andere Mindestmarge als Zubehör.

    ## Welche Grenzen gelten für Preisvorschläge?

    Einige Grenzen sind fest. Kein Vorschlag liegt unter der Mindestmarge, gerechnet vom Nettopreis nach Abzug des Einkaufspreises. Kein Schritt ändert den Preis um mehr als 10 %. Nach jeder Preisänderung, auch einer von Hand, ist 14 Tage Ruhe. Gerundet wird auf einen Preis mit 9 am Ende, etwa 4,69 € oder 12,49 €.

    Ohne Einkaufspreis gibt es keinen Vorschlag, denn ohne ihn lässt sich die Marge nicht rechnen. Artikel mit laufendem MHD-Angebot und neue Artikel mit weniger als 28 Tagen Verkaufsdaten lässt wawisys ebenfalls aus. Den Einkaufspreis trägst du beim Lieferanten ein, wie im Beitrag zu [Einkauf und Wareneingang](/blog/einkauf-und-wareneingang).

    ## Wie gebe ich einen Preis frei?

    Unter „KI Automat“ → „Preise“ steht jeder Vorschlag mit altem und neuem Preis, der Marge vorher und nachher und dem Grund. Unter „Rechnung“ stehen alle Schritte mit Zahlen. Du übernimmst einzeln oder mehrere auf einmal. Hat sich ein Vorschlag inzwischen geändert, etwa weil gerade verkauft wurde, lehnt wawisys ab und rechnet neu.

    Im Shop ändert sich dann nur der Preis, ohne Streichpreis. Bei Senkungen zeigt die Freigabe den niedrigsten Preis der letzten 30 Tage. Den brauchst du, falls du die Senkung als Rabatt bewirbst (§ 11 Preisangabenverordnung).

    Unter „Zuletzt übernommen“ nimmst du eine Änderung 30 Tage lang mit einem Klick zurück, solange der Preis seitdem nicht anders geändert wurde.
  `,
  faq: [
    {
      q: "Ändert wawisys Preise von selbst?",
      a: "Nein. Preisvorschläge gelten erst, wenn du sie übernimmst. Eine KI ist nicht beteiligt, die Rechnung folgt festen Regeln, die du einstellst.",
    },
    {
      q: "Kann ein Vorschlag unter meinen Einkaufspreis fallen?",
      a: "Nein. Jeder Vorschlag hält die Mindestmarge, die du für alle Artikel oder je Kategorie festlegst. Ohne Einkaufspreis gibt es keinen Vorschlag.",
    },
    {
      q: "Zeigt der Shop einen Streichpreis?",
      a: "Nein, der Shop zeigt nur den neuen Preis. Den niedrigsten Preis der letzten 30 Tage siehst du in der Freigabe, falls du die Senkung bewerben willst.",
    },
  ],
  related: ["mhd-ware-nachbestellen", "bestellvorschlag-aus-abverkauf", "einkauf-und-wareneingang"],
} satisfies BlogPost;
