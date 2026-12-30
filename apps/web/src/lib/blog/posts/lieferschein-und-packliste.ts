import type { BlogPost } from "../types";

export default {
  slug: "lieferschein-und-packliste",
  title: "Lieferschein und Packliste: schneller packen mit wawisys",
  description:
    "Lieferschein ohne Preise je Bestellung und eine Packliste über bis zu 50 Bestellungen: wawisys zählt zusammen, was aus dem Lager kommt, zum Abhaken.",
  date: "2026-12-22",
  kind: "Neu",
  keywords: ["Lieferschein", "Packliste", "Pickliste", "Kommissionierung", "Versand vorbereiten"],
  answer:
    "In wawisys druckst du je Bestellung einen Lieferschein ohne Preise – mit Set- und Box-Inhalt und bei Geschenken mit dem Gruß. Unter „Bestellungen“ → „Packen“ wählst du bis zu 50 bezahlte Bestellungen: Die Packliste zählt zusammen, was aus dem Lager kommt, mit Kästchen zum Abhaken, und alle Lieferscheine kommen in einem PDF.",
  body: `
    Wer täglich viele Pakete packt, läuft sonst für jede Bestellung einzeln durchs Lager. Mit Packliste und Lieferschein holst du alles in einem Gang und legst jedem Paket das richtige Blatt bei.

    ## Was steht auf dem Lieferschein?

    Positionen und Mengen ohne Preise. [Sets](/blog/sets-und-stuecklisten) und Abo-Boxen stehen mit ihrem Inhalt da, und bei Geschenken steht der Gruß darauf. In der Bestellung tippst du „Lieferschein (PDF)“.

    ## Wie funktioniert die Packliste?

    1. In „Bestellungen“ oben „Packen“ tippen.
    2. Bezahlte Bestellungen mit Versand anhaken – höchstens 50.
    3. „Packliste drucken“ zählt zusammen, was aus dem Lager kommt, mit Kästchen zum Abhaken.
    4. „Lieferscheine drucken“ gibt alle Lieferscheine der Auswahl in einem PDF.

    So holst du zum Beispiel 14 Mal dieselbe Teesorte in einem Gang statt in 14 einzelnen.

    ## Wie geht es nach dem Packen weiter?

    Mit Etiketten: In „Bestellungen“ oben „Etiketten erstellen“ tippen, bis zu 20 Bestellungen anhaken und alle als PDF drucken – mehr dazu unter [Versandetiketten mit Sendcloud oder DHL](/blog/versandetiketten-sendcloud-dhl). Mit dem Versand entsteht die [Rechnung als E-Rechnung](/blog/e-rechnung-zugferd-xrechnung), und der Kunde bekommt seine Versandmail.

    ## Welche Bestellungen erscheinen beim Packen?

    Bezahlte Bestellungen mit Versand, die noch nicht verschickt sind – also alles unter „Zu versenden“. Dazu gehören auch Bestellungen auf [Rechnung](/blog/kauf-auf-rechnung-mahnwesen), denn die gehen vor der Zahlung raus. Digitale Artikel ohne Versand fehlen, sie brauchen kein Paket.
  `,
  faq: [
    {
      q: "Stehen Preise auf dem Lieferschein?",
      a: "Nein. Der Lieferschein aus wawisys zeigt Positionen und Mengen ohne Preise, bei Geschenken mit dem Gruß.",
    },
    {
      q: "Wie viele Bestellungen passen auf eine Packliste?",
      a: "Bis zu 50 bezahlte Bestellungen mit Versand auf einmal.",
    },
    {
      q: "Zeigt der Lieferschein den Inhalt von Sets?",
      a: "Ja. Sets und Abo-Boxen erscheinen mit ihrem Inhalt.",
    },
  ],
  related: [
    "barcodescanner-im-lager",
    "bestellung-abwickeln",
    "teillieferung-im-online-shop",
    "lagerplaetze-verwalten",
    "versandetiketten-sendcloud-dhl",
    "sets-und-stuecklisten",
    "lager-und-mindestbestand",
  ],
} satisfies BlogPost;
