import type { BlogPost } from "../types";

export default {
  slug: "datev-export",
  title: "DATEV-Export für den Steuerberater: Buchungsstapel und Belege",
  description:
    "DATEV-Export aus wawisys: Rechnungen als DATEV-Buchungsstapel (SKR03 oder SKR04) für den Steuerberater herunterladen, auf Wunsch mit allen PDFs als ZIP.",
  seoTitle: "DATEV-Export für den Steuerberater: Buchungsstapel",
  date: "2026-12-21",
  kind: "Neu",
  keywords: ["DATEV-Export", "Buchungsstapel", "Steuerberater", "SKR03", "SKR04"],
  answer:
    "Für den DATEV-Export lädst du unter Einstellungen → „Buchhaltung (DATEV)“ deine Rechnungen als DATEV-Buchungsstapel (EXTF) für einen Zeitraum herunter, auf Wunsch mit allen Rechnungs-PDFs als ZIP. Du trägst einmal Berater- und Mandantennummer ein und wählst SKR03 oder SKR04; die Erlöskonten schlägt wawisys vor. Der Steuerberater liest die Datei über „Buchungsstapel importieren“ in DATEV ein.",
  body: `
    Jeden Monat Rechnungen sammeln, abtippen oder einzeln weiterleiten – das entfällt. Der DATEV-Export macht aus allen Rechnungen eines Zeitraums eine Datei, die der Steuerberater direkt einliest.

    ## Wie richte ich den DATEV-Export ein?

    1. Unter Einstellungen → „Buchhaltung (DATEV)“ Berater- und Mandantennummer vom Steuerberater eintragen.
    2. Den Kontenrahmen wählen, SKR03 oder SKR04 – die Erlöskonten werden vorgeschlagen.
    3. Speichern.

    ## Wie exportiere ich?

    1. Zeitraum wählen – vorgewählt ist der Vormonat.
    2. „DATEV-Buchungsstapel (CSV)“ oder „Mit Rechnungs-PDFs (ZIP)“ tippen.
    3. Die Datei an den Steuerberater schicken oder selbst in DATEV Rechnungswesen über „Buchungsstapel importieren“ einlesen.

    ## Was steht im Buchungsstapel?

    Je Rechnung und Steuersatz eine Buchung brutto vom Debitor an das Erlöskonto; Belegfeld 1 ist die Rechnungsnummer. Die Erlöskonten sind Automatikkonten, DATEV rechnet die Umsatzsteuer selbst heraus. Vorschläge: SKR03 8400 und 8300, SKR04 4400 und 4300, für Kleinunternehmer 8195 bzw. 4185.

    ## Sammeldebitor oder eigene Debitoren?

    Standard ist ein Sammeldebitor (10000). Mit „Kundennummer als Debitor“ bekommt jeder Kunde mit Kundenkonto sein eigenes Debitorenkonto.

    ## Was steht nicht im Export?

    - Testrechnungen.
    - Erstattungen und Stornos – die bucht der Steuerberater über die Zahlungen.
    - [Mahngebühren](/blog/kauf-auf-rechnung-mahnwesen), weil sie kein Umsatz sind.
    - Belege aus dem [Archiv](/blog/alte-rechnungen-uebernehmen), denn sie sind im alten System schon gebucht.

    Ein Stapel darf nicht über das Wirtschaftsjahr hinausgehen. Die Rechnungs-PDFs im ZIP sind [E-Rechnungen nach ZUGFeRD](/blog/e-rechnung-zugferd-xrechnung). Den Export darf, wer Umsätze sehen darf – etwa die Rolle Buchhaltung.
  `,
  faq: [
    {
      q: "Welche Kontenrahmen unterstützt der DATEV-Export?",
      a: "SKR03 und SKR04. wawisys schlägt passende Erlöskonten je Steuersatz vor, auch für Kleinunternehmer.",
    },
    {
      q: "Sind Stornos und Erstattungen im DATEV-Export?",
      a: "Nein. Sie stehen nicht im Buchungsstapel; der Steuerberater bucht sie über die Zahlungen.",
    },
    {
      q: "Bekommt mein Steuerberater auch die Rechnungen selbst?",
      a: "Ja. „Mit Rechnungs-PDFs (ZIP)“ liefert den Buchungsstapel zusammen mit allen Rechnungs-PDFs des Zeitraums.",
    },
  ],
  related: [
    "gutschrift-bei-ruecksendung",
    "e-rechnung-zugferd-xrechnung",
    "rollen-und-rechte",
    "alte-rechnungen-uebernehmen",
  ],
} satisfies BlogPost;
