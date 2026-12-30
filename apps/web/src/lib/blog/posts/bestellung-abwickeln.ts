import { VIDEO_ORDER_PROCESSING } from "@wawisys/ui/videos";
import type { BlogPost } from "../types";

export default {
  slug: "bestellung-abwickeln",
  title: "Bestellung abwickeln im Online-Shop: Zahlung, Versand, Rechnung (Video)",
  seoTitle: "Bestellung abwickeln im Online-Shop – Video – wawisys",
  description:
    "Bestellung abwickeln in unter einer Minute: Zahlungseingang bestätigen, als versendet markieren, Rechnung per Mail senden, Bestand bucht sich selbst aus.",
  date: "2026-12-30",
  kind: "Anleitung",
  keywords: [
    "bestellung abwickeln",
    "Bestellung im Online-Shop bearbeiten",
    "Bestellung versenden",
    "Rechnung per Mail",
  ],
  answer:
    "Eine Bestellung abwickeln geht in wawisys unter „Bestellungen“: Bestellung öffnen, bei Vorkasse nach dem Geldeingang „Zahlung eingegangen“ tippen, dann „Als versendet markieren“ und die Sendungsnummer eintragen. Der Kunde bekommt eine Mail mit Sendungsnummer und Rechnung als PDF; den verkauften Artikel bucht wawisys selbst aus dem Bestand.",
  body: `
    Wie du eine Bestellung abwickeln kannst, zeigt das Video in unter einer Minute: vom Kauf im Shop über den Zahlungseingang bis zu Versand und Rechnung. Darunter stehen die Schritte zum Nachlesen.

    ## Wie kann ich eine Bestellung abwickeln?

    1. Der Kunde kauft im Shop und gibt an der Kasse Adresse und Zahlart an.
    2. In der Verwaltung unter „Bestellungen“ die neue Bestellung öffnen.
    3. Bei Vorkasse nach dem Geldeingang unter „Abwickeln“ „Zahlung eingegangen“ tippen und bestätigen.
    4. „Als versendet markieren“ tippen und die Sendungsnummer eintragen.
    5. Den Lieferschein holst du an der Bestellung mit „Lieferschein (PDF)“ und legst ihn dem Paket bei.

    ## Was bekommt der Kunde nach dem Versand?

    Mit „Als versendet markieren“ geht eine Mail mit Sendungsnummer und Rechnung als PDF an den Kunden. Den verkauften Artikel bucht wawisys selbst aus dem Bestand, du musst nichts nachtragen. Wie Lieferschein und Packliste beim Packen helfen, steht unter [Lieferschein und Packliste](/blog/lieferschein-und-packliste); Etiketten druckst du mit [Versandetiketten über Sendcloud und DHL](/blog/versandetiketten-sendcloud-dhl).

    ## Was gilt bei Vorkasse und anderen Zahlarten?

    Bei Vorkasse bestätigst du den Zahlungseingang selbst, danach kannst du versenden. Welche Zahlarten der Shop anbietet, erklärt [Zahlarten im Shop](/blog/zahlarten-im-shop). Die Schritte sind in der wawisys Cloud und in der selbst installierten Version gleich.
  `,
  faq: [
    {
      q: "Wie lange dauert es, eine Bestellung abwickeln zu lassen?",
      a: "Vom Öffnen der Bestellung bis zur Versandmail mit Rechnung dauert es weniger als eine Minute, wie im Video.",
    },
    {
      q: "Muss ich nach dem Bestellung abwickeln den Bestand selbst ändern?",
      a: "Nein. wawisys bucht den verkauften Artikel selbst aus dem Bestand.",
    },
  ],
  related: ["lieferschein-und-packliste", "versandetiketten-sendcloud-dhl", "zahlarten-im-shop"],
  video: VIDEO_ORDER_PROCESSING,
} satisfies BlogPost;
