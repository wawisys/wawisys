import type { BlogPost } from "../types";

export default {
  slug: "kauf-auf-rechnung-mahnwesen",
  title: "Kauf auf Rechnung mit Mahnwesen: Zahlungsziel, offene Posten und Mahnstufen",
  seoTitle: "Kauf auf Rechnung mit Mahnwesen im Online-Shop",
  description:
    "Kauf auf Rechnung für freigegebene Kunden: Zahlungsziel und Kreditlimit, Liste der offenen Posten und bis zu drei Mahnstufen mit Mahngebühr und Mahn-PDF.",
  date: "2026-12-22",
  kind: "Neu",
  keywords: ["Kauf auf Rechnung", "Mahnwesen", "offene Posten", "Mahngebühr", "Zahlungsziel"],
  answer:
    "Mit Kauf auf Rechnung in wawisys zahlen freigegebene Kunden nach Erhalt der Ware innerhalb eines Zahlungsziels, standardmäßig 14 Tage ab Versand. Je Kunde legst du Zahlungsziel und Kreditlimit fest. Unter „Offene Posten“ siehst du alle unbezahlten Rechnungen, und das Mahnwesen verschickt bis zu drei Stufen mit Mahngebühr als PDF – von Hand oder automatisch.",
  body: `
    Geschäftskunden und Stammkunden erwarten oft, auf Rechnung kaufen zu können. Das Risiko trägst du selbst – darum bietet wawisys die Zahlart nur Kunden an, die du ausdrücklich freigibst.

    ## Wie richte ich Kauf auf Rechnung ein?

    1. Unter Einstellungen → „Zahlung“ „Kauf auf Rechnung“ einschalten und das Zahlungsziel festlegen. Im Firmenprofil muss eine IBAN stehen.
    2. Beim Kunden unter „Kauf auf Rechnung“ „Darf auf Rechnung kaufen“ anhaken – bei Bedarf mit eigenem Zahlungsziel und Kreditlimit über alle offenen Rechnungen.

    ## Wie bestellt der Kunde?

    In der Kasse tippt er „Melde dich an“ und bekommt einen Anmeldelink per Mail. Danach steht „Kauf auf Rechnung“ zur Wahl, und die E-Mail-Adresse ist fest – so kann niemand mit fremder Adresse auf Rechnung bestellen. Reicht das Kreditlimit nicht, wählt der Kunde eine andere [Zahlart](/blog/zahlarten-im-shop). Abos gehen nicht auf Rechnung.

    ## Wann wird die Rechnung fällig?

    Die Bestellung steht sofort unter „Zu versenden“: Du versendest vor der Zahlung. Mit dem Versand beginnt das Zahlungsziel; Rechnung, [E-Rechnung](/blog/e-rechnung-zugferd-xrechnung) und Versandmail nennen das Fälligkeitsdatum.

    ## Wo sehe ich offene Posten?

    Unter „Bestellungen“ → „Offene Posten“: alle unbezahlten Rechnungen mit Fälligkeit, Tagen im Verzug und Mahnstufe. Kommt das Geld, tippst du „Zahlung eingegangen“ mit Betrag und Datum vom Kontoauszug – auch als Teilzahlung. Wie du [Verzugszinsen berechnen](/blog/verzugszinsen-berechnen) lässt und Teilzahlungen buchst, steht in einem eigenen Beitrag.

    ## Wie funktioniert das Mahnwesen?

    Du wählst 1 bis 3 Stufen:

    1. **Zahlungserinnerung** – kostenlos, einige Tage nach Fälligkeit.
    2. **1. Mahnung** – mit Mahngebühr, nach der eingestellten Frist.
    3. **Letzte Mahnung** – danach geht nichts mehr automatisch raus, und du bekommst einen Hinweis.

    Jede Stufe geht als PDF an den Kunden. Die Mahngebühr stellst du ein (Standard 2,50 €, höchstens 40 €). „Überfällige Rechnungen automatisch mahnen“ lässt das stündlich laufen; sonst tippst du in der Bestellung „Zahlungserinnerung senden“ bzw. „1. Mahnung senden“. Ob du nach der letzten Stufe einen Mahnbescheid beantragst oder ein Inkasso beauftragst, entscheidest du.

    ## Stehen Mahngebühren in der Buchhaltung?

    Nicht im Umsatz: Mahngebühren sind Schadensersatz, darauf fällt keine Umsatzsteuer an. Darum stehen sie weder auf der Rechnung noch im [DATEV-Export](/blog/datev-export). Bei Vorkasse hilft dagegen die [Zahlungserinnerung bei Vorkasse](/blog/zahlungserinnerungen-vorkasse).
  `,
  faq: [
    {
      q: "Wer darf in meinem Shop Kauf auf Rechnung nutzen?",
      a: "Nur Kunden, die du im Admin freigibst. Sie melden sich in der Kasse per Mail-Link an; erst dann wird die Zahlart angeboten.",
    },
    {
      q: "Wie hoch darf eine Mahngebühr sein?",
      a: "In wawisys stellst du sie selbst ein, Standard sind 2,50 € und höchstens 40 €. Die erste Stufe, die Zahlungserinnerung, ist immer kostenlos.",
    },
    {
      q: "Fällt auf Mahngebühren Umsatzsteuer an?",
      a: "Nein. Mahngebühren sind Schadensersatz ohne Umsatzsteuer; wawisys führt sie deshalb nicht auf der Rechnung und nicht im DATEV-Export.",
    },
  ],
  related: [
    "verzugszinsen-berechnen",
    "gutschrift-bei-ruecksendung",
    "zahlungserinnerungen-vorkasse",
    "zahlarten-im-shop",
    "e-rechnung-zugferd-xrechnung",
    "wawisys-blog",
  ],
} satisfies BlogPost;
