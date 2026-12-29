import type { BlogPost } from "../types";

export default {
  slug: "abos-verkaufen",
  title: "Abos verkaufen im Online-Shop: Abo-Pläne, Boxen und Mitgliedschaften",
  seoTitle: "Abos verkaufen im Online-Shop – ohne Zusatz-App",
  description:
    "Abos verkaufen im Online-Shop: Abo-Pläne mit Intervall, Rabattstaffel, Probezeit, Prepaid, Boxen und Mitgliedschaften – in wawisys eingebaut und kostenlos.",
  date: "2026-12-08",
  kind: "Anleitung",
  keywords: [
    "Abos verkaufen",
    "Abos im Online-Shop",
    "Abo-Shop",
    "Abo-Box",
    "Mitgliedschaft verkaufen",
    "wiederkehrende Bestellungen",
  ],
  answer:
    "Abos verkaufen geht in wawisys ohne Zusatz-App: Unter Einstellungen → „Abos“ schaltest du Abos ein und legst Abo-Pläne mit Rhythmus, Rabatt, Probezeit, Prepaid oder Mindestlaufzeit an. Boxen und Mitgliedschaften gehen auch. Automatische Abbuchungen laufen über Mollie, und Abos sind in jedem Tarif kostenlos.",
  body: `
    Wiederkehrende Bestellungen sind für viele Händler das planbarste Geschäft: Kaffee alle vier Wochen, Futter jeden Monat, eine Box zum Quartal. Wer mit wawisys Abos verkaufen will, findet alles eingebaut – Plan, Kasse, Kundenportal, Abbuchung und Auswertung.

    ## Abos verkaufen: Wie lege ich einen Abo-Plan an?

    1. Unter Einstellungen → „Abos“ „Abos im Shop anbieten“ anhaken und die Bezahlung wählen.
    2. „Neuer Abo-Plan“ tippen, Name und „Liefern und abrechnen alle“ festlegen, z. B. 4 Wochen.
    3. Einen Abo-Rabatt eintragen – bei Bedarf gestaffelt, mit Probezeit, Prepaid oder „Mindestlaufzeit in Lieferungen“.
    4. Unter „Gilt für“ ganze Kategorien, einzelne Artikel oder [nur bestimmte Varianten](/blog/abo-fuer-bestimmte-varianten) wählen. „Nur im Abo“ macht einen Artikel einzeln unkaufbar.
    5. „Aktiv – im Shop anbieten“ anhaken und „Abo-Plan anlegen“ tippen.

    ## Welche Abo-Arten gibt es?

    - **Klassisches Abo:** derselbe Artikel im festen Rhythmus.
    - **Abo-Box** mit wechselndem Inhalt, eingestellt am Artikel unter „Abo-Box“.
    - **Mitgliedschaft:** Ein Plan mit Mitgliedschaft schaltet Kategorien frei, die „Nur für Mitglieder“ sind.
    - **Prepaid:** mehrere Lieferungen im Voraus bezahlt.

    ## Was können Kunden selbst?

    Im Kundenportal überspringen, verschieben, pausieren oder kündigen Kunden ihr Abo selbst. Beim Kündigen fragt wawisys nach dem Grund und kann ein Angebot zeigen, das du unter „Kündigungsgründe und Angebote“ festlegst. Die Mails rund ums Abo passt du unter „Abo-Mails“ an.

    ## Wie wird ein Abo bezahlt?

    Automatische Abbuchung per Karte, SEPA-Lastschrift oder PayPal läuft über [Mollie](/blog/zahlarten-im-shop). Ohne Mollie geht der Rechnungsmodus: Zu jeder Lieferung kommt eine Rechnung. Jede Abo-Lieferung wird eine normale Bestellung mit Rechnung und Lagerbuchung.

    ## Wie behalte ich den Überblick?

    Die [Abo-Auswertung](/blog/abo-kennzahlen) zeigt MRR, Abwanderung und Bindung, der Zahlungskalender die anstehenden Abbuchungen und die Bestandsprognose, wie viel Ware die nächsten Lieferungen brauchen.

    ## Ich habe schon Abos bei einem anderen Anbieter – was nun?

    Laufende Abos aus Seal Subscriptions, Recharge, Appstle oder Stripe ziehen per CSV um – mit Inhalt, Rhythmus, nächstem Termin und bisherigem Preis. Erst danach im alten System kündigen, sonst wird doppelt geliefert. Für den Rest des Shops gibt es den [Shop-Umzug](/blog/shop-umzug).
  `,
  faq: [
    {
      q: "Kosten Abos in wawisys extra?",
      a: "Nein. Abos verkaufen ist in jedem Tarif von wawisys enthalten, eine Zusatz-App ist nicht nötig.",
    },
    {
      q: "Brauche ich Mollie für Abos?",
      a: "Für automatische Abbuchungen per Karte, SEPA-Lastschrift oder PayPal ja. Ohne Mollie geht der Rechnungsmodus, bei dem zu jeder Lieferung eine Rechnung kommt.",
    },
    {
      q: "Können Kunden ihr Abo selbst kündigen?",
      a: "Ja. Im Kundenportal überspringen, verschieben, pausieren oder kündigen Kunden selbst; in der Fußzeile steht außerdem der Pflichtlink „Verträge hier kündigen“.",
    },
  ],
  related: ["kundenkonto-im-online-shop", "abo-kennzahlen", "zahlarten-im-shop", "rabattcodes"],
} satisfies BlogPost;
