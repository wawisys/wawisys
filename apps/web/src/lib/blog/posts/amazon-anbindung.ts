import type { BlogPost } from "../types";

export default {
  slug: "amazon-anbindung",
  title: "Amazon-Anbindung: Angebote, Bestand und Bestellungen mit Amazon.de abgleichen",
  seoTitle: "Amazon-Anbindung für Shop und Lager – mit wawisys",
  description:
    "Die Amazon-Anbindung in wawisys: Angebote per EAN zu Produkten bei Amazon.de, ein Bestand für Shop und Amazon, Bestellungen automatisch, Sendungsnummer zurück.",
  date: "2026-12-24",
  kind: "Neu",
  keywords: [
    "Amazon-Anbindung",
    "Amazon Schnittstelle",
    "Bestandsabgleich Amazon",
    "Seller Central",
    "Multichannel",
  ],
  answer:
    "Mit der Amazon-Anbindung gibst du wawisys für dein Verkäuferkonto bei Amazon.de frei und stellst Angebote zu Produkten ein, die es bei Amazon schon gibt. wawisys findet sie über die EAN. Alle fünf Minuten gleicht wawisys ab: Bestand und Preis gehen zu Amazon, Bestellungen kommen als normale Bestellung herein, und beim Versand geht die Sendungsnummer zurück an Amazon.",
  body: `
    Wer im eigenen Shop und bei Amazon verkauft, braucht einen Bestand für beide Kanäle. Sonst geht die letzte Packung zweimal weg. Mit der Amazon-Anbindung in wawisys zählt jeder Verkauf überall – wie schon bei der [eBay-Anbindung](/blog/ebay-anbindung).

    ## Wie richte ich die Amazon-Anbindung ein?

    1. Unter Einstellungen → „Marktplätze (eBay, Amazon)“ auf „Mit Amazon verbinden“ tippen.
    2. In Seller Central anmelden und wawisys freigeben. Dein Amazon-Passwort sieht wawisys nicht.
    3. Fertig – die Einstellungsseite zeigt den Namen deines Amazon-Shops und den letzten Abgleich.

    Voraussetzung ist ein professionelles Verkäuferkonto bei Amazon.de. Amazon verlangt, die Freigabe einmal im Jahr zu erneuern; wawisys erinnert dich vorher.

    ## Wie kommen meine Artikel zu Amazon?

    Im Artikel tippst du auf „Bei Amazon verkaufen“. wawisys sucht das passende Produkt bei Amazon.de über die EAN der Variante und trägt die ASIN ein. Findet wawisys nichts, trägst du die ASIN selbst ein. Auf Wunsch setzt du einen eigenen Amazon-Preis, sonst gilt der Shop-Preis. Dein Angebot hängt sich an das vorhandene Produkt: Texte und Bilder kommen von Amazon, von wawisys kommen Zustand „neu“, Preis und Bestand. Lehnt Amazon ein Angebot ab, steht der Grund direkt am Angebot.

    ## Was passiert mit Bestand und Bestellungen?

    Verkauft der Shop, sinkt der Bestand bei Amazon beim nächsten Abgleich – und umgekehrt. Bei Amazon steht der verkaufbare Bestand wie im Shop, ohne [abgelaufene Chargen](/blog/chargen-und-mhd).

    Bezahlte Amazon-Bestellungen landen mit dem Zeichen „Amazon“ in wawisys, mit Steuer und Bestandsbuchung. Du packst sie mit [Lieferschein und Packliste](/blog/lieferschein-und-packliste) und druckst das [Versandetikett](/blog/versandetiketten-sendcloud-dhl). Mit Sendungsnummer meldet wawisys den Versand an Amazon. Ohne Nummer bestätigst du ihn selbst in Seller Central, denn Amazon verlangt eine Nummer.

    Die Käuferdaten von Amazon nutzt wawisys nur für die Bestellung. Es entsteht kein Kundenkonto in wawisys.

    ## Wie laufen Storno und Erstattung bei Amazon-Bestellungen?

    Stornos und Erstattungen erledigst du in Seller Central, denn Amazon hat das Geld eingezogen. Storniert eine Bestellung vor dem Versand, übernimmt wawisys das beim nächsten Abgleich und bucht den Bestand zurück.
  `,
  faq: [
    {
      q: "Kann die Amazon-Anbindung neue Produkte bei Amazon anlegen?",
      a: "Nein. wawisys stellt Angebote zu Produkten ein, die es bei Amazon.de schon gibt, und findet sie über die EAN oder die ASIN.",
    },
    {
      q: "Wie oft gleicht die Amazon-Anbindung den Bestand ab?",
      a: "Alle fünf Minuten. Dabei gehen nur Angebote zu Amazon, deren Bestand oder Preis sich seit dem letzten Abgleich geändert hat.",
    },
    {
      q: "Holt wawisys auch Bestellungen, die Amazon selbst versendet?",
      a: "Nein. wawisys holt nur Bestellungen, die du selbst versendest. Bestellungen, die Amazon aus dem eigenen Lager verschickt, bleiben bei Amazon.",
    },
  ],
  related: [
    "ebay-anbindung",
    "otto-anbindung",
    "lager-und-mindestbestand",
    "warenwirtschaft-und-online-shop",
  ],
} satisfies BlogPost;
