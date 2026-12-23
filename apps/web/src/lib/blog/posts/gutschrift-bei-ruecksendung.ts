import type { BlogPost } from "../types";

export default {
  slug: "gutschrift-bei-ruecksendung",
  title: "Gutschrift bei Rücksendung: Ware zurücknehmen, erstatten und korrigieren",
  seoTitle: "Gutschrift bei Rücksendung im Online-Shop",
  description:
    "Gutschrift bei Rücksendung in wawisys: Positionen erfassen, Ware einbuchen, über Mollie, PayPal oder Stripe erstatten und die Gutschrift als PDF schicken.",
  date: "2026-12-23",
  kind: "Neu",
  keywords: [
    "Gutschrift bei Rücksendung",
    "Rücksendung",
    "Teilerstattung",
    "Rechnungskorrektur",
    "Retoure",
  ],
  answer:
    "Mit der Gutschrift bei Rücksendung in wawisys erfasst du in einer versendeten Bestellung, welche Positionen zurückgekommen sind, und entscheidest je Position, ob sie wieder ins Lager geht. Die Erstattung läuft bei Mollie, PayPal und Stripe automatisch über den Anbieter, bei Vorkasse zeigt wawisys den Betrag zum Zurücküberweisen. Gibt es eine Rechnung, entsteht eine Gutschrift mit eigener Nummer (GS-00001) als PDF mit E-Rechnung, und der Kunde bekommt sie per Mail.",
  body: `
    Ein Kunde widerruft, ein Artikel kommt beschädigt an oder es wurde das Falsche geliefert: Nach dem Versand lässt sich eine Bestellung nicht mehr einfach stornieren. Dafür gibt es in der Bestellung jetzt den Bereich „Rücksendungen“ – mit Erstattung und Gutschrift bei Rücksendung in einem Schritt.

    ## Wie erfasse ich eine Rücksendung?

    1. Bestellung öffnen – sie muss versendet sein – und zu „Rücksendungen“ scrollen.
    2. Je Position die zurückgekommene Menge eintragen. „Zurück ins Lager“ ist angehakt; nimm den Haken weg, wenn die Ware nicht mehr verkaufbar ist.
    3. Grund wählen: Widerruf, Defekt oder beschädigt, Falscher Artikel geliefert oder Sonstiges. Bei Bedarf Versandkosten mit erstatten.
    4. „Rücksendung erfassen“ tippen.

    Ware, die zurück ins Lager geht, steht sofort wieder im Bestand und im [Lagerjournal](/blog/lager-und-mindestbestand) als „Rücksendung“. Eine Bestellung kann mehrfach Rücksendungen bekommen, bis alle Positionen zurück sind.

    ## Wie kommt das Geld zum Kunden zurück?

    Der Betrag ergibt sich aus den Positionen – mit dem anteiligen Rabatt, falls ein [Rabattcode](/blog/rabattcodes) genutzt wurde. Wie erstattet wird, hängt von der [Zahlart](/blog/zahlarten-im-shop) ab:

    - **Mollie, PayPal, Stripe:** wawisys erstattet den Teilbetrag direkt beim Anbieter. Ein zweiter Versuch nach einem Fehler erstattet nicht doppelt.
    - **Vorkasse oder schon bezahlte Rechnung:** wawisys zeigt „Bitte 20,00 € selbst an den Kunden überweisen.“
    - **Kauf auf Rechnung, noch nicht bezahlt:** Die Gutschrift mindert die offene Rechnung. Unter „Offene Posten“ und im [Mahnwesen](/blog/kauf-auf-rechnung-mahnwesen) zählt nur noch der Rest.

    ## Wann entsteht die Gutschrift bei Rücksendung?

    Mit der Erstattung, wenn es zur Bestellung eine Rechnung gibt. Die Gutschrift bekommt eine eigene, fortlaufende Nummer (GS-00001, Testbestellungen TEST-GS-00001), nennt die ursprüngliche Rechnung und lässt sich nicht mehr ändern. Sie steht als PDF/A-3 mit eingebetteter [E-Rechnung](/blog/e-rechnung-zugferd-xrechnung) in der Bestellung, und der Kunde bekommt sie mit der Mail „Erstattung zu Bestellung …“ im Anhang.

    Auf dem PDF steht „Gutschrift (Rechnungskorrektur)“. So ist klar, dass es eine Korrektur deiner Rechnung ist und keine Gutschrift im Sinne von § 14 Abs. 2 UStG, bei der ein Käufer über eine Lieferung abrechnet.

    ## Wer darf Rücksendungen erfassen und erstatten?

    Erfassen darf, wer versenden darf, also auch die Rolle „Versand“. Erstatten dürfen nur Inhaber und Verwaltung – wie beim Stornieren. Erfasst jemand aus dem Versand eine Rücksendung, bleibt die Erstattung offen, bis Inhaber oder Verwaltung auf „Jetzt erstatten“ tippen. Mehr dazu unter [Rollen und Rechte](/blog/rollen-und-rechte).

    ## Was sieht die Steuerberatung?

    Im [DATEV-Export](/blog/datev-export) steht die Gutschrift als Buchung im Haben mit Bezug auf die Rechnungsnummer, das PDF liegt im Ordner „Gutschriften“.
  `,
  faq: [
    {
      q: "Wann erstellt wawisys eine Gutschrift bei Rücksendung?",
      a: "Sobald die Rücksendung erstattet ist und es zur Bestellung eine Rechnung gibt. Die Gutschrift bekommt eine eigene Nummer, nennt die Rechnung und geht als PDF an den Kunden.",
    },
    {
      q: "Erstattet wawisys bei Vorkasse automatisch?",
      a: "Nein. Bei Vorkasse überweist du selbst; wawisys zeigt dir den Betrag. Bei Mollie, PayPal und Stripe erstattet wawisys direkt über den Anbieter.",
    },
    {
      q: "Was passiert mit beschädigter Ware?",
      a: "Nimm bei der Position den Haken bei „Zurück ins Lager“ weg. Dann wird erstattet, aber der Bestand nicht erhöht.",
    },
  ],
  related: [
    "kauf-auf-rechnung-mahnwesen",
    "datev-export",
    "e-rechnung-zugferd-xrechnung",
    "wawisys-blog",
  ],
} satisfies BlogPost;
