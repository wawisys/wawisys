import type { BlogPost } from "../types";

export default {
  slug: "ebay-anbindung",
  title: "eBay-Anbindung: Artikel, Bestand und Bestellungen mit eBay abgleichen",
  seoTitle: "eBay-Anbindung für Shop und Lager – mit wawisys",
  description:
    "Die eBay-Anbindung in wawisys: Artikel bei eBay.de einstellen, ein Bestand für Shop und eBay, bezahlte Bestellungen automatisch, Sendungsnummer zurück zu eBay.",
  date: "2026-12-24",
  kind: "Neu",
  keywords: [
    "eBay-Anbindung",
    "eBay Schnittstelle",
    "Bestandsabgleich eBay",
    "Marktplatz-Anbindung",
    "Multichannel",
  ],
  answer:
    "Mit der eBay-Anbindung verbindest du dein eBay-Verkäuferkonto mit wawisys und stellst Artikel direkt aus der Warenwirtschaft bei eBay.de ein. Alle fünf Minuten gleicht wawisys ab: Bestand und Preis gehen zu eBay, bezahlte eBay-Bestellungen kommen als normale Bestellung herein, und beim Versand geht die Sendungsnummer zurück an eBay. Shop und eBay teilen sich einen Bestand.",
  body: `
    Wer neben dem eigenen Shop auch bei eBay verkauft, pflegt Bestände oft doppelt – und verkauft im ungünstigen Moment dieselbe letzte Packung zweimal. Mit der eBay-Anbindung in wawisys gibt es einen Bestand für beide Kanäle.

    ## Wie richte ich die eBay-Anbindung ein?

    1. Unter Einstellungen → „Marktplätze (eBay, Amazon)“ auf „Mit eBay verbinden“ tippen, bei eBay anmelden und zustimmen. Dein eBay-Passwort sieht wawisys nicht.
    2. wawisys legt den Versandort aus deiner Firmenadresse an. Dafür braucht die Firma Straße, PLZ, Ort und Telefon.
    3. Deine Geschäftsrichtlinien von eBay für Versand, Zahlung und Rücknahme wählen und speichern.

    Voraussetzung ist ein gewerbliches eBay-Verkäuferkonto mit diesen Richtlinien.

    ## Wie kommen meine Artikel zu eBay?

    Im Artikel tippst du auf „Bei eBay verkaufen“. Du wählst eine Kategorie – wawisys schlägt passende Kategorien von eBay zum Titel vor –, trägst auf Wunsch einen eigenen eBay-Preis ein und ergänzt Merkmale wie „Marke: …“. Artikel mit mehreren Varianten werden ein [Angebot mit Auswahl](/blog/ebay-variantenangebot), etwa nach Größe. Titel, Beschreibung, Bilder, EAN und Bestand kommen aus dem Artikel. Fehlt eBay noch etwas, steht die Meldung direkt am Angebot.

    ## Was passiert mit Bestand und Bestellungen?

    Verkauft der Shop, sinkt der Bestand bei eBay beim nächsten Abgleich – und umgekehrt. Bei eBay steht der verkaufbare Bestand wie im Shop; nicht verkaufbare Lager und [abgelaufene Chargen](/blog/chargen-und-mhd) zählen nicht.

    Bezahlte eBay-Bestellungen landen als Bestellung mit dem Zeichen „eBay“ in wawisys, mit Steuer und Bestandsbuchung. Du packst sie wie jede andere Bestellung mit [Lieferschein und Packliste](/blog/lieferschein-und-packliste) und druckst das [Versandetikett](/blog/versandetiketten-sendcloud-dhl). Sobald du versendest, meldet wawisys den Versand mit Sendungsnummer an eBay. Rechnung und Versandmail verschickt wawisys wie im Shop; die Bestellbestätigung kommt von eBay.

    ## Wie laufen Storno und Erstattung bei eBay-Bestellungen?

    Stornos und Erstattungen erledigst du bei eBay, denn eBay hat das Geld eingezogen. Storniert eine Bestellung vor dem Versand, übernimmt wawisys das beim nächsten Abgleich und bucht den Bestand zurück.
  `,
  faq: [
    {
      q: "Wie oft gleicht die eBay-Anbindung den Bestand ab?",
      a: "Alle fünf Minuten. Dabei gehen nur Angebote zu eBay, deren Bestand oder Preis sich seit dem letzten Abgleich geändert hat.",
    },
    {
      q: "Kann ich bei eBay einen anderen Preis nehmen als im Shop?",
      a: "Ja. Je Variante trägst du einen eigenen eBay-Preis ein; bleibt das Feld leer, gilt der Shop-Preis.",
    },
    {
      q: "Was passiert, wenn ich die Verbindung trenne?",
      a: "wawisys gleicht dann nichts mehr ab. Deine Angebote bei eBay bleiben bestehen, bis du sie dort oder vorher im Artikel beendest.",
    },
  ],
  related: ["amazon-anbindung", "lager-und-mindestbestand", "versandetiketten-sendcloud-dhl"],
} satisfies BlogPost;
