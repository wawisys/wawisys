import type { BlogPost } from "../types";

export default {
  slug: "rabattcodes",
  title: "Rabattcodes im Online-Shop: Prozent, Festbetrag und Gratisversand",
  description:
    "Rabattcodes anlegen: Prozent, fester Betrag oder Gratisversand, mit Mindestwert, Zeitraum und Grenzen – und als Link, der den Code direkt in den Warenkorb legt.",
  seoTitle: "Rabattcodes: Prozent, Festbetrag und Gratisversand",
  date: "2026-12-16",
  kind: "Anleitung",
  keywords: [
    "Rabattcodes",
    "Gutscheincode Shop",
    "Gratisversand Aktion",
    "Rabatt Link",
    "Neukundenrabatt",
  ],
  answer:
    "Rabattcodes legst du in wawisys unter „Rabatte“ → „Rabattcodes“ an: als Prozent, festen Betrag oder Gratisversand, auf Wunsch mit Mindestwarenwert, Zeitraum, Einlösungsgrenzen oder nur für die erste Bestellung. Hängst du „?rabatt=CODE“ an die Shop-Adresse, liegt der Code beim Kunden schon im Warenkorb – ideal für Newsletter und Social Media.",
  body: `
    Ein Rabattcode ist das einfachste Werkzeug für Aktionen: Willkommensrabatt, Gratisversand am Wochenende, Dankeschön nach einer Bewertung.

    ## Wie lege ich einen Rabattcode an?

    1. Unter „Rabatte“ den Reiter „Rabattcodes“ öffnen und „Neuer Code“ wählen.
    2. „Code“ und „Art“ festlegen – Prozent, fester Betrag oder Gratisversand – und den Rabatt eintragen.
    3. Bei Bedarf Mindestwarenwert, „Gültig ab“, „Gültig bis einschließlich“, „Einlösungen insgesamt“ und „Einlösungen je Kunde“ ausfüllen oder „Nur für die erste Bestellung eines Kunden“ anhaken.
    4. „Rabattcode anlegen“ tippen.

    Kunden geben den Code im Warenkorb oder in der Kasse unter „Rabattcode eingeben“ ein.

    ## Wie teile ich einen Code als Link?

    Hänge „?rabatt=CODE“ an die Adresse deines Shops, z. B. „/?rabatt=WILLKOMMEN10“. Wer dem Link folgt, hat den Code schon im Warenkorb. Das eignet sich für [Newsletter](/blog/newsletter-double-opt-in), Social Media und QR-Codes.

    ## Gelten Rabattcodes auch für Abos?

    Ja, zusätzlich zu Abo- und Mitgliederrabatt. Bei Prozent-Codes legt „Bei Abos“ fest, ob der Rabatt nur für die erste Bestellung, die ersten Lieferungen oder jede Lieferung gilt. Der Kunde sieht das in der Kasse bei den Abo-Bedingungen – mehr unter [Abos verkaufen](/blog/abos-verkaufen).

    ## Was steht auf der Rechnung?

    Der Rabatt steht als eigene Zeile; die Umsatzsteuer sinkt je Steuersatz anteilig. Auch in der [E-Rechnung](/blog/e-rechnung-zugferd-xrechnung) ist er sauber ausgewiesen.

    ## Gut zu wissen

    - Ein Code je Bestellung.
    - Wird eine Bestellung storniert, zählt ihre Einlösung nicht mehr.
    - Ein eingelöster Code lässt sich nur pausieren, nicht löschen – Code, Art und Wert bleiben dann fest.
  `,
  faq: [
    {
      q: "Kann ein Kunde mehrere Rabattcodes kombinieren?",
      a: "Nein. Je Bestellung gilt ein Rabattcode; er kommt aber zusätzlich zu Abo- und Mitgliederrabatt.",
    },
    {
      q: "Wie lege ich einen Rabattcode direkt in den Warenkorb?",
      a: "Hänge „?rabatt=CODE“ an die Shop-Adresse. Wer den Link öffnet, hat den Code schon im Warenkorb.",
    },
    {
      q: "Kann ich einen benutzten Rabattcode löschen?",
      a: "Nein, ein eingelöster Code lässt sich nur pausieren, damit Rechnungen nachvollziehbar bleiben.",
    },
  ],
  related: ["newsletter-double-opt-in", "produktbewertungen", "abos-verkaufen"],
} satisfies BlogPost;
