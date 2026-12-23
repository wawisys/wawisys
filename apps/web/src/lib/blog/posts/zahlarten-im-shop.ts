import type { BlogPost } from "../types";

export default {
  slug: "zahlarten-im-shop",
  title: "Zahlarten im Online-Shop: Mollie, PayPal, Stripe und Vorkasse",
  description:
    "Welche Zahlarten im Online-Shop? wawisys bietet Mollie, PayPal und Stripe mit eigenem Konto sowie Vorkasse per Überweisung – das Geld geht direkt an dich.",
  seoTitle: "Zahlarten im Shop: Mollie, PayPal, Stripe, Vorkasse",
  date: "2026-12-13",
  updated: "2026-12-22",
  kind: "Neu",
  keywords: ["Zahlarten im Online-Shop", "PayPal im Shop", "Stripe Shop", "Mollie", "Vorkasse"],
  answer:
    "In wawisys bietest du Zahlarten im Online-Shop über Mollie (Karte, PayPal, Klarna, Apple Pay und mehr), über dein eigenes PayPal-Geschäftskonto, über Stripe sowie Vorkasse per Überweisung an. Das Geld geht immer direkt an dich, wawisys nimmt keine Umsatzbeteiligung. Freigegebene Kunden können auch auf Rechnung kaufen.",
  body: `
    Die Kasse entscheidet, ob ein Kunde kauft. Darum lassen sich in wawisys mehrere Anbieter verbinden – mit deinem eigenen Konto, ohne Zwischenhändler.

    ## Welche Zahlarten gibt es?

    - **Mollie:** Karte, PayPal, Klarna, Apple Pay, iDEAL und mehr über ein Konto. Mollie bucht auch [Abos](/blog/abos-verkaufen) automatisch ab.
    - **PayPal** direkt über dein PayPal-Geschäftskonto.
    - **Stripe:** Kreditkarte, Apple Pay und Google Pay über deinen Stripe-Account.
    - **Vorkasse per Überweisung** – aktiv, sobald im Firmenprofil eine IBAN steht. Mit [Zahlungserinnerungen](/blog/zahlungserinnerungen-vorkasse), wenn das Geld ausbleibt.
    - **Kauf auf Rechnung** für Kunden, die du freigibst – siehe [Kauf auf Rechnung mit Mahnwesen](/blog/kauf-auf-rechnung-mahnwesen).

    ## Wie verbinde ich Mollie?

    1. Unter Einstellungen → „Zahlung“ „Mit Mollie verbinden“ tippen.
    2. Bei Mollie anmelden und wawisys freigeben.
    3. Die Zahlarten im Mollie-Dashboard einschalten.

    Bis Mollie dein Konto für echtes Geld freigeschaltet hat, laufen nur Testzahlungen.

    ## Wie verbinde ich PayPal?

    1. Auf developer.paypal.com mit dem Geschäftskonto anmelden und unter „Apps & Credentials“ eine App anlegen.
    2. Unter Einstellungen → „Zahlung“ bei PayPal die Umgebung wählen, Client-ID und Secret eintragen und „Prüfen und speichern“ tippen.

    Im Entwurf werden nur Sandbox-Zugangsdaten angeboten, im geöffneten Shop nur Live-Zugangsdaten.

    ## Wie verbinde ich Stripe?

    1. Im Stripe-Dashboard unter Entwickler → „API-Schlüssel“ den Secret Key kopieren.
    2. Unter Einstellungen → „Zahlung“ bei Stripe einfügen und „Prüfen und speichern“ tippen.
    3. Die Zahlarten im Stripe-Dashboard einschalten.

    Kommt ein Kunde nach der Zahlung nicht zurück in den Shop, gleicht wawisys die Zahlung nach einigen Minuten selbst ab.

    ## Was passiert bei einem Storno?

    Stornierst du eine mit Mollie, PayPal oder Stripe bezahlte Bestellung vor dem Versand, erstattet der Anbieter den Betrag. Bei Vorkasse überweist du ihn selbst zurück. Zahlungsanbieter verbinden und trennen darf nur der Inhaber.
  `,
  faq: [
    {
      q: "Bekommt wawisys einen Anteil an meinen Umsätzen?",
      a: "Nein. Das Geld geht direkt über deinen Zahlungsanbieter an dich, und wawisys nimmt in keinem Tarif eine Umsatzbeteiligung.",
    },
    {
      q: "Kann ich PayPal ohne Mollie anbieten?",
      a: "Ja. PayPal lässt sich direkt mit deinem PayPal-Geschäftskonto verbinden, Stripe ebenso mit deinem Stripe-Account.",
    },
    {
      q: "Wann ist Vorkasse aktiv?",
      a: "Vorkasse per Überweisung ist aktiv, sobald im Firmenprofil eine IBAN eingetragen ist.",
    },
  ],
  related: ["zahlungserinnerungen-vorkasse", "kauf-auf-rechnung-mahnwesen", "shop-eroeffnen"],
} satisfies BlogPost;
