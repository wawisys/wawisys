import type { BlogPost } from "../types";

export default {
  slug: "wawisys-rechnung",
  title: "wawisys Rechnung: zu jeder Tarif-Zahlung ein Beleg mit E-Rechnung",
  seoTitle: "wawisys Rechnung – Beleg zu jeder Tarif-Zahlung",
  description:
    "Die wawisys Rechnung kommt zu jeder Zahlung für deinen Tarif per Mail, als PDF mit E-Rechnung (ZUGFeRD). Alle Belege liegen unter Einstellungen → Abo-Tarif.",
  date: "2026-12-25",
  kind: "Neu",
  keywords: [
    "wawisys Rechnung",
    "Rechnung Shopsystem",
    "E-Rechnung empfangen",
    "ZUGFeRD Rechnung",
    "Gutschrift Tarifwechsel",
  ],
  answer:
    "Die wawisys Rechnung entsteht automatisch zu jeder Zahlung für deinen Tarif über PayPal. Sie kommt als PDF per Mail an den Inhaber und enthält die E-Rechnung im Format ZUGFeRD, die deine Buchhaltung direkt einlesen kann. Alle Rechnungen und Gutschriften stehen unter Einstellungen → Abo-Tarif. Tarife gibt es vorerst für Firmen mit Sitz in Deutschland.",
  body: `
    Deinen Tarif bezahlst du über PayPal. Für die Buchhaltung brauchst du dazu eine ordentliche Rechnung, und die kommt jetzt von selbst.

    ## Wann kommt die wawisys Rechnung?

    Sobald PayPal den Beitrag für deinen Tarif abgebucht hat, legt wawisys die Rechnung an und schickt sie per Mail an den Inhaber deiner Firma. Das gilt für die erste Zahlung und für jede Verlängerung, monatlich oder jährlich. Meldet sich PayPal einmal nicht sofort, holt wawisys die Zahlung innerhalb einer Stunde nach. Zu jeder Zahlung gibt es genau eine Rechnung.

    ## Was steht auf der Rechnung?

    - Aussteller ist die Studio Luy UG, die wawisys betreibt, mit USt-IdNr. und Handelsregister.
    - Empfänger ist deine Firma mit der Anschrift aus Einstellungen → Firma.
    - Die Rechnungsnummer folgt dem Muster WS-2026-00001.
    - Leistungszeitraum, Tarif und Abo-Nummer bei PayPal.
    - Netto, 19 % Umsatzsteuer und brutto, dazu der Vermerk, dass über PayPal bezahlt ist.

    In der PDF steckt die Rechnung zusätzlich als [E-Rechnung](/blog/e-rechnung-zugferd-xrechnung) im Format ZUGFeRD (Profil EN 16931). Seit 2025 müssen Firmen in Deutschland E-Rechnungen empfangen können. Mit der wawisys Rechnung bekommst du sie gleich in dieser Form. Für den [DATEV-Export](/blog/datev-export) an deinen Steuerberater legst du sie einfach zu deinen Eingangsrechnungen.

    ## Was passiert beim Tarifwechsel?

    Wechselst du in einen größeren Tarif, gilt er sofort, und PayPal erstattet den nicht genutzten Rest des bisherigen Beitrags. Über diesen Betrag bekommst du eine Gutschrift mit eigener Nummer und Bezug auf die ursprüngliche Rechnung. Dasselbe gilt, wenn eine Zahlung bei PayPal ganz erstattet oder zurückgebucht wird.

    ## Wo finde ich alle Rechnungen?

    Unter Einstellungen → Abo-Tarif stehen unter „Rechnungen“ alle Belege, die neuesten zuerst. Mit „PDF öffnen“ lädst du jede Rechnung und jede Gutschrift erneut herunter. Den Tarif und seine Rechnungen sieht nur der Inhaber.

    Tarife gibt es vorerst nur für Firmen mit Sitz in Deutschland. Trag vor dem Abschluss die Anschrift deiner Firma ein, denn sie steht auf der Rechnung. Der Tarif ist einer der Pflichtpunkte, bevor du deinen [Shop eröffnen](/blog/shop-eroeffnen) kannst.
  `,
  faq: [
    {
      q: "Bekomme ich die wawisys Rechnung auch als E-Rechnung?",
      a: "Ja. Die PDF enthält die Rechnung zusätzlich als ZUGFeRD-Datei (EN 16931), die Buchhaltungsprogramme direkt einlesen.",
    },
    {
      q: "Ich bin Kleinunternehmer – stimmt die Umsatzsteuer auf der wawisys Rechnung?",
      a: "Ja. Die Studio Luy UG berechnet 19 % Umsatzsteuer, auch an Kleinunternehmer. Als Kleinunternehmer kannst du sie nur nicht als Vorsteuer abziehen.",
    },
    {
      q: "Kann eine Firma aus Österreich oder der Schweiz einen Tarif buchen?",
      a: "Noch nicht. Für Firmen außerhalb Deutschlands kommt die Abrechnung später. Bis dahin nutzen sie wawisys mit den Grenzen von Start, ohne wawisys Rechnung.",
    },
  ],
  related: ["e-rechnung-zugferd-xrechnung", "datev-export", "shop-eroeffnen"],
} satisfies BlogPost;
