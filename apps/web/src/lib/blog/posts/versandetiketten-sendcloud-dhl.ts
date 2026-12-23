import type { BlogPost } from "../types";

export default {
  slug: "versandetiketten-sendcloud-dhl",
  title: "Versandetiketten drucken: mit Sendcloud oder DHL direkt",
  description:
    "Versandetiketten direkt aus der Bestellung: mit Sendcloud für DHL, DPD, Hermes, GLS und UPS oder mit DHL Geschäftskunden direkt – inkl. Sendungsverfolgung.",
  date: "2026-12-17",
  kind: "Anleitung",
  keywords: [
    "Versandetiketten",
    "Sendcloud",
    "DHL Geschäftskunden",
    "Versandzonen",
    "Sendungsverfolgung",
  ],
  answer:
    "Versandetiketten druckst du in wawisys direkt in der Bestellung: Mit Sendcloud (der kostenlose Tarif genügt) für Versanddienste wie DHL, DPD, Hermes, GLS oder UPS, oder mit DHL Geschäftskunden direkt. Versandart und Gewicht sind vorausgefüllt, die Sendungsnummer wird übernommen, und bis zu 20 Etiketten entstehen auf einmal.",
  body: `
    Abschreiben von Adressen ins Versandportal kostet Zeit und erzeugt Tippfehler. Mit einer Versand-Anbindung entsteht das Etikett direkt aus der Bestellung.

    ## Wie richte ich Versandzonen ein?

    Unter Einstellungen → „Versand“ legst du Zonen mit Ländern, Versandkosten, „Kostenlos ab €“ und Lieferzeit an. Jedes Land steht in genau einer Zone; mindestens eine ist Pflicht für die [Eröffnung](/blog/shop-eroeffnen). Für Abo-Lieferungen gibt es einen eigenen Versandpreis.

    ## Wie verbinde ich Sendcloud?

    1. In Sendcloud unter Einstellungen → Integrationen → Sendcloud API Schlüssel anlegen.
    2. In wawisys bei „Versandetiketten mit Sendcloud“ Public und Secret Key eintragen und „Mit Sendcloud verbinden“ tippen.
    3. Absender, Etikettformat (A4 oder A6), Verpackungs- und Standardgewicht festlegen und je Zone die Versandart wählen, z. B. DHL Paket.

    Trägst du in Sendcloud die Webhook-Adresse ein, zeigt jede Bestellung den Stand und „Zugestellt“ mit Datum.

    ## Wie geht es mit DHL direkt?

    Bei „DHL Geschäftskunden direkt“ trägst du den Systembenutzer aus dem DHL-Geschäftskundenportal, das Passwort und die Abrechnungsnummern für DHL Paket, Kleinpaket und Paket International ein. wawisys prüft alles sofort bei DHL. Mit „Testmodus“ probierst du es kostenlos in der DHL-Sandbox aus. Den Zustellstatus fragt wawisys alle paar Stunden bei DHL ab.

    ## Wie erstelle ich Versandetiketten?

    In der Bestellung unter „Versandetikett“ sind Versandart und Gewicht vorausgefüllt. „Etikett erstellen“ übernimmt die Sendungsnummer und markiert – mit Häkchen – gleich als versendet; der Kunde bekommt eine Mail. „Etikett drucken (PDF)“ öffnet es zum Drucken.

    Viele auf einmal: In „Bestellungen“ oben „Etiketten erstellen“ tippen, bis zu 20 bezahlte Bestellungen anhaken und „Alle drucken (PDF)“. Dazu passen [Lieferschein und Packliste](/blog/lieferschein-und-packliste).

    ## Gut zu wissen

    - Das Gewicht je Variante trägst du im Artikel ein; ohne Gewicht zählt das Standardgewicht.
    - Testbestellungen bekommen ein kostenloses Test-Etikett.
    - Für die Schweiz und Liechtenstein erstellst du das Etikett mit Zolldaten beim Versanddienst.
    - Mit dem Versand entsteht die [Rechnung als E-Rechnung](/blog/e-rechnung-zugferd-xrechnung).
  `,
  faq: [
    {
      q: "Brauche ich einen kostenpflichtigen Sendcloud-Tarif?",
      a: "Nein. Für die Anbindung an wawisys genügt der kostenlose Tarif von Sendcloud.",
    },
    {
      q: "Kann ich DHL ohne Sendcloud nutzen?",
      a: "Ja. Mit DHL Geschäftskunden direkt trägst du Systembenutzer und Abrechnungsnummern ein und erstellst DHL-Etiketten ohne Umweg.",
    },
    {
      q: "Wie viele Versandetiketten kann ich auf einmal erstellen?",
      a: "Bis zu 20 bezahlte Bestellungen ohne Etikett auf einmal, gedruckt als ein PDF.",
    },
  ],
  related: ["lieferschein-und-packliste", "shop-eroeffnen", "e-rechnung-zugferd-xrechnung"],
} satisfies BlogPost;
