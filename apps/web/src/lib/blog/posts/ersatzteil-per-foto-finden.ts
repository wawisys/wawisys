import type { BlogPost } from "../types";

export default {
  slug: "ersatzteil-per-foto-finden",
  title: "Ersatzteil per Foto finden: Kunden lesen die Nummer vom Typenschild mit der Handy-Kamera",
  seoTitle: "Ersatzteil per Foto finden – Kamera-Suche im Shop",
  description:
    "Ersatzteil per Foto finden: Kunden fotografieren das Typenschild, wawisys liest die Nummer im Browser und sucht danach. Das Foto verlässt das Handy nie.",
  date: "2026-12-31",
  kind: "Neu",
  keywords: [
    "ersatzteil per foto finden",
    "Typenschild fotografieren",
    "Kamera-Suche Online-Shop",
    "Herstellernummer scannen",
  ],
  answer:
    "Ein Ersatzteil per Foto finden geht in wawisys-Shops mit dem Kamera-Knopf neben „Suchen“: Der Kunde hält das Handy auf das Typenschild, tippt „Foto“ und wählt die erkannte Nummer. Die Texterkennung läuft im Browser des Kunden, das Bild wird weder hochgeladen noch gespeichert. Zum Shop geht nur die Nummer, wie beim Tippen.",
  body: `
    Auf einem Typenschild stehen Modell, Seriennummer, Spannung und oft eine lange Teilenummer mit Leerzeichen und Bindestrichen. Das abzutippen ist am Handy mühsam, und ein Zahlendreher führt ins Leere. Mit der Kamera-Suche können Kunden ein Ersatzteil per Foto finden.

    ## Wie können Kunden ein Ersatzteil per Foto finden?

    Neben dem großen Suchfeld steht ein Kamera-Knopf. Ein Tipp öffnet die Kamera, ein zweiter auf „Foto“ hält das Bild fest. wawisys liest den Text und Barcodes darauf und zeigt bis zu sechs Nummern zum Antippen. Nummern hinter Beschriftungen wie „Art.-Nr.“, „Type“, „Model“ oder „PNC“ kommen zuerst, Seriennummern nach hinten. Wo der Shop schon Treffer hat, steht die Zahl dabei, und diese Nummern rücken nach vorn. Ein Tipp auf eine Nummer öffnet die Suche, die wie die [Suche nach Herstellernummer](/blog/suche-nach-herstellernummer) Leerzeichen und Bindestriche ignoriert.

    ## Was passiert mit dem Foto?

    Nichts verlässt das Handy. Das Standbild liegt nur im Arbeitsspeicher des Browsers, landet nicht in der Galerie und wird nach dem Lesen gelöscht, die Kamera geht aus. Texterkennung und Barcode-Leser lädt der Browser vom eigenen Shop-Server, nicht von fremden Diensten. Zum Shop geht nur die Nummer, die der Kunde antippt – dieselbe Anfrage wie beim Tippen.

    ## Wie schalte ich die Kamera-Suche ein?

    Unter „Shop gestalten“ den Abschnitt „Suche“ öffnen und „Kamera-Knopf zeigen“ einschalten. Der Knopf erscheint dann im Abschnitt und auf der Suchseite. Er zeigt sich nur auf Geräten mit Kamera; ohne bleibt alles wie bisher. Damit die Nummern Treffer bringen, gehören die OE- und Vergleichsnummern an die Artikel. Wie das große Suchfeld sonst funktioniert, steht im Beitrag zur [Suche im Online-Shop](/blog/suche-im-online-shop).
  `,
  faq: [
    {
      q: "Ersatzteil per Foto finden – brauchen Kunden dafür eine App?",
      a: "Nein. Es läuft im Browser am Handy. Beim ersten Mal fragt der Browser, ob der Shop die Kamera benutzen darf.",
    },
    {
      q: "Wird das Foto auf dem Server gespeichert?",
      a: "Nein. Das Bild bleibt im Browser des Kunden und wird nach dem Lesen gelöscht. Zum Shop geht nur die angetippte Nummer.",
    },
    {
      q: "Was, wenn keine Nummer erkannt wird?",
      a: "Dann steht dort „Keine Nummer erkannt“ mit dem Tipp, näher heranzugehen und für Licht zu sorgen. „Nochmal“ startet die Kamera neu, oder der Kunde tippt die Nummer ein.",
    },
  ],
  related: ["suche-nach-herstellernummer", "suche-im-online-shop", "marke-in-den-produktdaten"],
} satisfies BlogPost;
