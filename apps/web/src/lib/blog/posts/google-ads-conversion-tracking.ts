import type { BlogPost } from "../types";

export default {
  slug: "google-ads-conversion-tracking",
  title: "Google Ads Conversion-Tracking im Online-Shop: Käufe mit Wert messen",
  seoTitle: "Google Ads Conversion-Tracking im Shop – wawisys",
  description:
    "Google Ads Conversion-Tracking in wawisys: Label eintragen, Käufe gehen mit Wert und Bestellnummer an Google Ads – nur mit Einwilligung, ohne Kundendaten.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: [
    "Google Ads Conversion-Tracking",
    "Google Ads Conversion",
    "Conversion-Label",
    "send_to",
    "Kauf-Conversion",
  ],
  answer:
    "Für das Google Ads Conversion-Tracking trägst du im Cookie-Banner unter „Dienste“ den Wert von send_to deiner Conversion-Aktion ein, also AW-…/Label. Bei jedem Kauf meldet der Shop dann Warenwert, Währung und Bestellnummer an Google Ads – nur wenn der Besucher den Werbe-Cookies zugestimmt hat, und ohne Namen oder E-Mail.",
  body: `
    Wer Anzeigen bei Google schaltet, will wissen, welche davon Umsatz bringen. Dafür braucht Google Ads eine Conversion: die Meldung „hier wurde gekauft, für so viel“. Das Google Ads Conversion-Tracking ist in wawisys Teil der App [Cookie-Banner](/blog/cookie-banner) – ohne eigenen Code und ohne Tag Manager.

    ## Wie richte ich das Google Ads Conversion-Tracking ein?

    1. In Google Ads eine Conversion-Aktion „Kauf“ für die Website anlegen und unter „Tag einrichten“ den Wert von send_to kopieren, z. B. AW-123456789/AbCdEfGh.
    2. In wawisys unter „Apps“ → „Cookie-Banner“ → „Dienste“ das Feld „Google-Ads-Conversion beim Kauf“ ausfüllen.
    3. Speichern. Die AW-Kennung lädt wawisys automatisch mit, auch wenn sie nicht unter „Google-Tag-IDs“ steht.

    ## Was geht beim Kauf an Google Ads?

    Auf der Bestellseite meldet der Shop den Kauf einmal: Warenwert der Artikel (brutto, ohne Versand), Währung und Bestellnummer. Über die Bestellnummer erkennt Google doppelte Meldungen, etwa wenn jemand die Seite neu lädt. Namen, Adressen und E-Mail-Adressen gehen nicht mit.

    ## Wann wird die Conversion gesendet?

    Nur mit Einwilligung in die Werbe-Cookies. Wer im Banner nur Analyse-Cookies erlaubt, löst in Google Analytics einen Kauf aus, in Google Ads aber keine Conversion. Lehnt jemand alles ab, geht nichts an Google. Weitere Dienste wie Meta- oder TikTok-Pixel bekommen den Kauf in ihrem eigenen Format, ebenfalls nur mit Einwilligung.

    Wie viel du insgesamt verkaufst, zeigt dir die [Warenwirtschaft mit Online-Shop](/blog/warenwirtschaft-und-online-shop) unabhängig davon – auch die Käufe ohne Einwilligung.
  `,
  faq: [
    {
      q: "Brauche ich für das Google Ads Conversion-Tracking den Google Tag Manager?",
      a: "Nein. wawisys lädt den Google-Tag selbst und sendet die Conversion beim Kauf, sobald du das Label im Cookie-Banner eingetragen hast.",
    },
    {
      q: "Sendet wawisys erweiterte Conversions mit der E-Mail des Käufers?",
      a: "Nein. Es gehen nur Warenwert, Währung und Bestellnummer an Google Ads, keine personenbezogenen Daten des Käufers.",
    },
  ],
  related: ["cookie-banner", "warenwirtschaft-und-online-shop", "shop-eroeffnen"],
} satisfies BlogPost;
