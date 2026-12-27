import type { BlogPost } from "../types";

export default {
  slug: "verzugszinsen-berechnen",
  title: "Verzugszinsen berechnen und Teilzahlungen buchen bei Kauf auf Rechnung",
  seoTitle: "Verzugszinsen berechnen und Teilzahlungen buchen – wawisys",
  description:
    "Verzugszinsen berechnen in wawisys: Basiszins plus 5 oder 9 Prozentpunkte ab der Zahlungserinnerung, Teilzahlungen mit Betrag und Datum, Rest in der Mahnung.",
  date: "2026-12-27",
  kind: "Neu",
  keywords: ["Verzugszinsen berechnen", "Teilzahlung", "Basiszinssatz", "offene Posten"],
  answer:
    "Verzugszinsen berechnen kann wawisys für Rechnungen beim Kauf auf Rechnung: ab dem Tag nach der Zahlungserinnerung auf den offenen Rechnungsbetrag, mit dem Basiszinssatz plus 5 Prozentpunkten, bei Rechnungen an eine Firma plus 9. Teilzahlungen buchst du mit Betrag und Datum; Mahnungen zeigen Zinsen, Zahlungen und den Rest. Der Schalter ist zuerst aus.",
  body: `
    Nicht jeder Kunde zahlt eine Rechnung auf einmal. Mancher überweist die Hälfte und den Rest im nächsten Monat, mancher zahlt erst nach der zweiten Mahnung. Für den [Kauf auf Rechnung mit Mahnwesen](/blog/kauf-auf-rechnung-mahnwesen) bucht wawisys jetzt Teilzahlungen und kann auf Wunsch Verzugszinsen berechnen.

    ## Wie buche ich eine Teilzahlung?

    Unter „Bestellungen“ → „Offene Posten“ oder in der Bestellung steht beim Zahlungseingang jetzt ein Feld „Betrag“. Es ist mit dem offenen Betrag vorbelegt. Trägst du weniger ein, ist es eine Teilzahlung: Die Rechnung bleibt offen, die Liste zeigt „… bezahlt“ und den Rest. Den Rest schlägt das Feld beim nächsten Mal von selbst vor. Ist alles da, ist die Rechnung erledigt. Mehr als offen ist, kannst du nicht buchen.

    Jeder Zahlungseingang steht in der Bestellung unter „Zahlungseingänge“. Eine Fehlbuchung nimmst du mit „Zurücknehmen“ zurück; war die Rechnung damit bezahlt, ist sie wieder offen. Auch der Kreditrahmen des Kunden rechnet nur noch mit dem Rest.

    ## Wie kann ich Verzugszinsen berechnen lassen?

    1. Unter Einstellungen → „Zahlung“ im Abschnitt „Verzugszinsen“ „Verzugszinsen berechnen“ anhaken.
    2. Den aktuellen Basiszinssatz eintragen, zum Beispiel 1,27 oder -0,88. Die Deutsche Bundesbank veröffentlicht ihn; er ändert sich zum 1. Januar und zum 1. Juli.
    3. Speichern.

    Ab dann laufen Zinsen ab dem Tag nach der ersten Zahlungserinnerung auf den offenen Rechnungsbetrag – denn mit der Mahnung ist der Kunde im Verzug. Der Satz folgt § 288 BGB: Basiszinssatz plus 5 Prozentpunkte, bei Rechnungen an eine Firma plus 9. Als Firma zählt eine Rechnungsanschrift mit Firmenname. Den eingetragenen Basiszinssatz rechnet wawisys für die ganze Laufzeit; trag ihn nach jeder Änderung neu ein.

    ## Was steht in der Mahnung?

    Die Mahnung führt Posten für Posten auf: Rechnung, Gutschriften, Mahngebühren, Verzugszinsen mit Satz und Beginn, abzüglich der Zahlungen – und darunter den offenen Betrag. Ist schon ein Teil eingegangen, schreibt sie „noch nicht der ganze Betrag“ statt „noch keine Zahlung“. In der Bestellung und unter „Offene Posten“ steht der Rest mit den Zinsen bis heute.

    Zahlungen tilgen nach § 367 BGB zuerst die Kosten, also Mahngebühren, dann die Zinsen und zuletzt die Rechnung. Zinsen fallen nur auf den Rechnungsbetrag an, nicht auf Gebühren oder frühere Zinsen. Wie Mahngebühren sind Verzugszinsen Schadensersatz ohne Umsatzsteuer und stehen weder auf der Rechnung noch im [DATEV-Export](/blog/datev-export).
  `,
  faq: [
    {
      q: "Muss ich Verzugszinsen berechnen lassen?",
      a: "Nein. Der Schalter ist zuerst aus; ohne ihn bucht wawisys Teilzahlungen und mahnt wie bisher, nur ohne Zinsen.",
    },
    {
      q: "Woher kenne ich den Basiszinssatz?",
      a: "Die Deutsche Bundesbank veröffentlicht ihn zweimal im Jahr; in den Einstellungen unter Zahlung steht der Link dorthin.",
    },
    {
      q: "Kann ich eine falsch gebuchte Teilzahlung löschen?",
      a: "Ja. In der Bestellung unter „Zahlungseingänge“ nimmst du sie zurück; die Rechnung zeigt dann wieder den alten Rest.",
    },
  ],
  related: ["kauf-auf-rechnung-mahnwesen", "zahlungserinnerungen-vorkasse", "datev-export"],
} satisfies BlogPost;
