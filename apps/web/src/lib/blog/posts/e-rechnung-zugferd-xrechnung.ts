import type { BlogPost } from "../types";

export default {
  slug: "e-rechnung-zugferd-xrechnung",
  title: "E-Rechnung im Online-Shop: ZUGFeRD und XRechnung automatisch",
  seoTitle: "E-Rechnung: ZUGFeRD und XRechnung automatisch",
  description:
    "Jede Rechnung aus wawisys ist eine E-Rechnung: ZUGFeRD-PDF nach EN 16931 (PDF/A-3) und XRechnung 3.0 zum Herunterladen – geprüft mit dem KoSIT-Validator.",
  date: "2026-12-21",
  kind: "Neu",
  keywords: ["E-Rechnung", "ZUGFeRD", "XRechnung", "EN 16931", "E-Rechnungspflicht"],
  answer:
    "Seit Dezember 2026 ist jede neue Rechnung aus wawisys eine E-Rechnung: ein ZUGFeRD-PDF (Profil EN 16931, PDF/A-3) mit eingebetteter XML, das Menschen lesen und Buchhaltungsprogramme automatisch einlesen. Für Behörden lädst du in der Bestellung zusätzlich eine XRechnung 3.0 herunter. Die Dateien wurden mit dem offiziellen KoSIT-Validator und veraPDF geprüft.",
  body: `
    In Deutschland müssen Unternehmen seit dem 1. Januar 2025 E-Rechnungen empfangen können. Ausstellen müssen sie E-Rechnungen im Inland zwischen Unternehmen (B2B) schrittweise: ab 2027 bei mehr als 800.000 € Vorjahresumsatz, ab 2028 alle. Mit wawisys bist du schon jetzt so weit – ohne Zusatzprogramm.

    ## Was ist eine E-Rechnung?

    Eine Rechnung in einem strukturierten, maschinenlesbaren Format nach der europäischen Norm EN 16931. Ein normales PDF zählt nicht dazu. Die zwei verbreiteten Formate in Deutschland sind **ZUGFeRD** (ein PDF mit eingebetteter XML-Datei) und **XRechnung** (reine XML-Datei, Standard für Behörden).

    ## Was erzeugt wawisys?

    - **ZUGFeRD 2.3 / Factur-X, Profil EN 16931:** Jede neue Rechnung entsteht als PDF/A-3 mit eingebetteter factur-x.xml. Sie sieht aus wie bisher, Buchhaltungsprogramme lesen die Daten automatisch.
    - **XRechnung 3.0 (CII):** Als eigene XML-Datei in der Bestellung unter „XRechnung (XML)“ – auch für ältere Rechnungen.

    Enthalten sind Verkäufer, Käufer, Lieferadresse, Positionen, Versand, [Rabattcodes](/blog/rabattcodes) als Abschlag je Steuersatz und die Steueraufschlüsselung genau wie auf der PDF. Kleinunternehmer erscheinen mit Hinweis auf § 19 UStG. Bei [Kauf auf Rechnung](/blog/kauf-auf-rechnung-mahnwesen) steht das Fälligkeitsdatum mit drin.

    ## Wie wurde das geprüft?

    Mit dem offiziellen KoSIT-Validator für XRechnung 3.0 und EN 16931: Beispiele mit mehreren Steuersätzen, Rabatt und Versand, Vorkasse und Kleinunternehmer waren gültig ohne Warnung. Die PDF ist laut veraPDF konform zu PDF/A-3b.

    ## Was muss ich tun?

    1. Im Firmenprofil Anschrift, Steuernummer oder USt-IdNr. und Bankverbindung pflegen.
    2. Für XRechnung zusätzlich Telefon und E-Mail eintragen – sie sind dort Pflicht.
    3. Bestellungen wie gewohnt versenden: Die Rechnung entsteht beim Versand.

    Den nächsten Schritt in die Buchhaltung macht der [DATEV-Export](/blog/datev-export) mit allen Rechnungs-PDFs als ZIP.
  `,
  faq: [
    {
      q: "Ab wann muss ich E-Rechnungen ausstellen?",
      a: "Für Rechnungen an andere Unternehmen im Inland ab 2027, wenn der Vorjahresumsatz über 800.000 € liegt, ab 2028 für alle. Empfangen können müssen Unternehmen E-Rechnungen schon seit dem 1. Januar 2025.",
    },
    {
      q: "Ist das Rechnungs-PDF aus wawisys eine E-Rechnung?",
      a: "Ja. Neue Rechnungen sind ZUGFeRD-PDFs im Profil EN 16931 mit eingebetteter XML und damit E-Rechnungen.",
    },
    {
      q: "Wo bekomme ich eine XRechnung für Behörden?",
      a: "In der Bestellung unter „XRechnung (XML)“. Dafür müssen Telefon und E-Mail im Firmenprofil stehen.",
    },
  ],
  related: [
    "datev-export",
    "wawisys-rechnung",
    "kauf-auf-rechnung-mahnwesen",
    "alte-rechnungen-uebernehmen",
  ],
} satisfies BlogPost;
