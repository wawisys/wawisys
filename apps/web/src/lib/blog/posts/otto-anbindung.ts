import type { BlogPost } from "../types";

export default {
  slug: "otto-anbindung",
  title: "OTTO-Anbindung: Artikel, Bestand und Bestellungen mit OTTO Market abgleichen",
  seoTitle: "OTTO-Anbindung für Shop und Lager – mit wawisys",
  description:
    "Die OTTO-Anbindung in wawisys: Artikel mit Kategorie, Marke und Produktsicherheit zu OTTO, ein Bestand für Shop und OTTO, Bestellungen und Versand automatisch.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: [
    "OTTO-Anbindung",
    "OTTO Market Schnittstelle",
    "Bestandsabgleich OTTO",
    "OTTO Partner Connect",
    "Multichannel",
  ],
  answer:
    "Mit der OTTO-Anbindung installierst du die wawisys-App in OTTO Partner Connect und stellst deine Artikel bei OTTO Market ein – mit OTTO-Kategorie, Marke, Merkmalen und Angaben zur Produktsicherheit. Alle fünf Minuten gleicht wawisys ab: Bestand und Preis gehen zu OTTO, Bestellungen kommen als normale Bestellung herein, und beim Versand gehen Sendungs- und Retouren-Sendungsnummer zurück an OTTO.",
  body: `
    Wer im eigenen Shop, bei eBay, Amazon und OTTO verkauft, braucht einen Bestand für alle Kanäle. Mit der OTTO-Anbindung in wawisys zählt jeder Verkauf überall – wie bei der [eBay-Anbindung](/blog/ebay-anbindung) und der [Amazon-Anbindung](/blog/amazon-anbindung).

    ## Wie richte ich die OTTO-Anbindung ein?

    1. Unter Einstellungen → „Marktplätze (eBay, Amazon, OTTO)“ auf „Mit OTTO verbinden“ tippen.
    2. Die wawisys-App in OTTO Partner Connect installieren und dich bei OTTO anmelden. Dein OTTO-Passwort sieht wawisys nicht.
    3. Versandprofil wählen und die Angaben zur Produktsicherheit prüfen – wawisys füllt sie mit deiner Firma vor, dazu kommt eine E-Mail oder Website.

    Voraussetzung ist ein Verkäuferkonto bei OTTO Market mit mindestens einem Versandprofil.

    ## Wie kommen meine Artikel zu OTTO?

    Anders als bei Amazon baut OTTO die Produktseite aus deinen Daten. Titel, Beschreibung, Bilder und EAN kommen aus dem Artikel in wawisys. Im Artikel tippst du auf „Bei OTTO verkaufen“, suchst die OTTO-Kategorie und die Marke aus OTTOs Markenliste und füllst die Merkmale aus, die OTTO für diese Kategorie kennt. Optionen wie Farbe oder Größe gehen je Variante von selbst mit. Stellt jemand anderes den Artikel her, trägst du den Hersteller dazu ein.

    OTTO prüft die Daten nach dem Übertragen. Angenommene Varianten gehen online, abgelehnte zeigen den Grund direkt an der Variante. Jede Variante braucht eine EAN.

    ## Was passiert mit Bestand und Bestellungen?

    Verkauft der Shop, sinkt der Bestand bei OTTO beim nächsten Abgleich – und umgekehrt. Bei OTTO steht der verkaufbare Bestand wie im Shop, ohne [abgelaufene Chargen](/blog/chargen-und-mhd).

    Freigegebene OTTO-Bestellungen landen mit dem Zeichen „OTTO“ in wawisys, mit Steuer und Bestandsbuchung. Die Käuferdaten nutzt wawisys nur für die Bestellung; es entsteht kein Kundenkonto. Du packst mit [Lieferschein und Packliste](/blog/lieferschein-und-packliste) und versendest wie gewohnt.

    ## Warum fragt die OTTO-Anbindung nach einer Retouren-Sendungsnummer?

    OTTO verlangt beim Paketversand zu jeder Position auch die Nummer des beiliegenden Rücksendeetiketts (DHL, Hermes oder GLS). Bei OTTO-Bestellungen fragt wawisys sie deshalb beim Versenden mit ab und meldet beides an OTTO – auch bei einer [Teillieferung](/blog/teillieferung-bei-ebay-und-amazon). Fehlt eine Nummer, sagt dir die Notiz der Bestellung, dass du den Versand in OTTO Partner Connect meldest.

    Stornos und Erstattungen erledigst du in OTTO Partner Connect. Storniert OTTO eine Bestellung vor dem Versand, übernimmt wawisys das beim nächsten Abgleich und bucht den Bestand zurück.
  `,
  faq: [
    {
      q: "Braucht die OTTO-Anbindung eine EAN für jeden Artikel?",
      a: "Ja. OTTO verlangt je Variante eine EAN, die nicht mit 2 beginnt. Fehlt sie, sagt dir wawisys das vor dem Übertragen.",
    },
    {
      q: "Wie oft gleicht die OTTO-Anbindung den Bestand ab?",
      a: "Alle fünf Minuten. Dabei gehen nur Varianten zu OTTO, deren Bestand oder Preis sich seit dem letzten Abgleich geändert hat.",
    },
    {
      q: "Kann ich einen Artikel bei OTTO wieder aus dem Verkauf nehmen?",
      a: "Ja. „Bei OTTO abschalten“ nimmt eine Variante aus dem Verkauf, „Wieder anbieten“ stellt sie zurück. Löschen kann man Produkte bei OTTO nicht.",
    },
  ],
  related: ["amazon-anbindung", "ebay-anbindung", "lager-und-mindestbestand"],
} satisfies BlogPost;
