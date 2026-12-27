import type { BlogPost } from "../types";

export default {
  slug: "teillieferung-im-online-shop",
  title: "Teillieferung im Online-Shop: verschicken, was da ist – mit Lieferschein je Sendung",
  seoTitle: "Teillieferung im Online-Shop mit wawisys",
  description:
    "Teillieferung in wawisys: verschicken, was da ist, der Kunde erfährt per Mail, was noch folgt. Lieferschein je Sendung, Rechnung mit der letzten Sendung.",
  date: "2026-12-25",
  kind: "Neu",
  keywords: [
    "Teillieferung",
    "Teillieferung Rechnung",
    "Lieferschein per Mail",
    "Teilsendung Online-Shop",
  ],
  answer:
    "Eine Teillieferung legst du in wawisys direkt in der Bestellung an: „Teilweise versenden“ öffnen, je Position die Menge für dieses Paket eintragen, Sendungsnummer dazu. Der Kunde bekommt eine Mail mit dem Inhalt des Pakets und dem, was noch folgt. Die Bestellung bleibt bezahlt, bis alles raus ist. Mit der letzten Sendung kommt die Rechnung über die ganze Bestellung.",
  body: `
    Ein Artikel ist ausverkauft, der Rest liegt im Regal. Bisher hieß das: warten, bis alles da ist, oder die Bestellung von Hand aufteilen. Jetzt verschickst du einfach, was da ist.

    ## Wie lege ich eine Teillieferung an?

    In der Bestellung steht unter „Abwickeln“ der Punkt „Teilweise versenden“. Dort steht jede Position mit der offenen Menge, schon eingetragen. Du änderst nur, was nicht ins Paket kommt. Dazu wählst du den Versanddienst und trägst die Sendungsnummer ein. Hast du schon ein [Versandetikett](/blog/versandetiketten-sendcloud-dhl) erstellt, ist die Sendungsnummer vorgeschlagen.

    Nach dem Speichern steht die Bestellung unter „Teilweise versendet“ und hat ein eigenes Abzeichen. Der Abschnitt „Sendungen“ zeigt jede Teillieferung mit Datum, Inhalt und Sendungsnummer. Die Nummer kannst du dort auch nachtragen. Geht der Rest raus, trägst du einfach die nächste Teillieferung ein. Sobald nichts mehr offen ist, ist die Bestellung versendet. „Als versendet markieren“ schickt ebenfalls den ganzen Rest als letzte Sendung.

    ## Was erfährt der Kunde?

    Zu jeder Teillieferung bekommt der Kunde eine Mail: was in diesem Paket ist, die Sendungsnummer mit Link zur Sendungsverfolgung und was noch folgt. Die Mail zur letzten Sendung nennt deren Inhalt und sagt, dass jetzt alles unterwegs ist. Auf der Bestellseite im Shop sieht der Kunde alle Sendungen.

    ## Wann kommt bei einer Teillieferung die Rechnung?

    Mit der letzten Sendung, über die ganze Bestellung. Erst dann gilt die Bestellung als versendet. Bei [Kauf auf Rechnung](/blog/kauf-auf-rechnung-mahnwesen) läuft das Zahlungsziel deshalb ab dem Tag, an dem alles raus ist. Auch die Bitte um eine Bewertung geht erst dann raus.

    Ist ein Teil verschickt, lässt sich die Bestellung nicht mehr stornieren. Verschick den Rest und erfasse danach eine [Rücksendung](/blog/gutschrift-bei-ruecksendung) für das, was zurückkommt.

    ## Lieferschein je Sendung

    Jede Sendung hat ihren eigenen [Lieferschein](/blog/lieferschein-und-packliste). Oben steht „Lieferschein – Teillieferung 1“, unten steht, was noch folgt. So reklamiert niemand ein fehlendes Teil, das schon unterwegs ist. Unter „Packen“ zeigen Packliste und Lieferschein nach einer Teillieferung nur noch den Rest.

    In Einstellungen → Versand gibt es zwei neue Schalter, beide zunächst aus. Mit dem ersten hängt der Lieferschein als PDF an der Versandmail, auch bei jeder Teillieferung. Mit dem zweiten öffnet sich der Lieferschein nach dem Versenden zum Drucken.

    Teillieferungen gehen seit dem 27. Dezember 2026 auch für Bestellungen von eBay und Amazon, mit einem Etikett je Sendung und über Claude – siehe [Teillieferung bei eBay und Amazon](/blog/teillieferung-bei-ebay-und-amazon). Wer Webhooks nutzt, bekommt zu jeder Teilsendung das Ereignis „order.partially_shipped“.
  `,
  faq: [
    {
      q: "Bekommt der Kunde bei jeder Teillieferung eine Rechnung?",
      a: "Nein. Die Rechnung über die ganze Bestellung kommt mit der letzten Sendung. Jede Teillieferung hat einen eigenen Lieferschein ohne Preise.",
    },
    {
      q: "Kann ich eine Teillieferung bei eBay oder Amazon anlegen?",
      a: "Ja. Seit dem 27. Dezember 2026 meldet wawisys jede Teillieferung mit ihren Artikeln und der Sendungsnummer an eBay bzw. Amazon.",
    },
    {
      q: "Kann ich den Lieferschein per Mail an den Kunden schicken?",
      a: "Ja. In Einstellungen → Versand „Lieferschein an die Versandmail hängen“ anhaken. Dann hängt er als PDF an jeder Versandmail, auch bei Teillieferungen.",
    },
  ],
  related: [
    "lieferschein-und-packliste",
    "versandetiketten-sendcloud-dhl",
    "kauf-auf-rechnung-mahnwesen",
  ],
} satisfies BlogPost;
