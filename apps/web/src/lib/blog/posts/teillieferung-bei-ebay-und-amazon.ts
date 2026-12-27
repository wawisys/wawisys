import type { BlogPost } from "../types";

export default {
  slug: "teillieferung-bei-ebay-und-amazon",
  title: "Teillieferung bei eBay und Amazon – mit Etikett je Sendung und über Claude",
  seoTitle: "Teillieferung bei eBay und Amazon melden – wawisys",
  description:
    "Teillieferung bei eBay und Amazon: wawisys meldet jede Sendung mit Artikeln und Sendungsnummer, mit Etikett je Paket – auch über Claude.",
  date: "2026-12-27",
  kind: "Neu",
  keywords: [
    "Teillieferung bei eBay und Amazon",
    "Teilversand eBay",
    "Teillieferung Amazon",
    "Versandetikett Teillieferung",
  ],
  answer:
    "Eine Teillieferung bei eBay und Amazon legst du in wawisys wie im eigenen Shop an: in der Bestellung „Teilweise versenden“, Mengen eintragen, fertig. Beim nächsten Abgleich meldet wawisys diese Sendung mit ihren Artikeln und der Sendungsnummer an den Marktplatz. Auf Wunsch entsteht dabei ein Versandetikett nur für dieses Paket, und Claude kann Teillieferungen ebenfalls anlegen.",
  body: `
    Bei einer Bestellung über eBay oder Amazon fehlt ein Artikel, der Rest liegt bereit. Bisher gingen Marktplatz-Bestellungen in wawisys nur als Ganzes raus. Jetzt geht eine Teillieferung bei eBay und Amazon genauso wie die [Teillieferung im eigenen Shop](/blog/teillieferung-im-online-shop): Du schickst, was da ist.

    ## Wie lege ich eine Teillieferung bei eBay und Amazon an?

    1. Die Bestellung öffnen und „Teilweise versenden“ aufklappen.
    2. Je Position die Menge für dieses Paket eintragen.
    3. Versanddienst und Sendungsnummer angeben – oder gleich ein Etikett erstellen lassen.
    4. „Diese Mengen versenden“ tippen.

    Beim nächsten Abgleich, spätestens nach fünf Minuten, meldet wawisys die Sendung an den Marktplatz: bei [eBay](/blog/ebay-anbindung) mit den Positionen und Mengen dieses Pakets, bei [Amazon](/blog/amazon-anbindung) zusätzlich mit einer eigenen Paketnummer. Der Käufer sieht dort jedes Paket mit seiner Sendungsverfolgung. Die letzte Sendung meldet wawisys genauso, danach gilt die Bestellung dort als versendet.

    Amazon verlangt zu jeder Sendung eine Sendungsnummer. Fehlt sie, schreibt wawisys einen Hinweis in die Notiz der Bestellung, und du bestätigst diese Sendung in Seller Central.

    ## Wie bekomme ich ein Etikett je Teillieferung?

    Ist Sendcloud oder DHL verbunden, steht in „Teilweise versenden“ das Häkchen „Etikett für diese Sendung erstellen“. Du wählst die Versandart; das Gewicht rechnet wawisys aus den eingetragenen Mengen, du kannst es auch selbst eintragen. Das [Versandetikett](/blog/versandetiketten-sendcloud-dhl) gehört dann zu dieser Teillieferung, seine Sendungsnummer steht in der Sendung, und unter „Sendungen“ druckst du es erneut. Für das nächste Paket erstellst du wieder ein eigenes Etikett. Das gilt für Shop- und Marktplatz-Bestellungen gleichermaßen.

    ## Kann Claude eine Teillieferung anlegen?

    Ja. Mit [Claude verbunden](/blog/claude-verbinden) sieht Claude bei den Bestellungen, was je Artikelnummer noch offen ist. Du sagst zum Beispiel: „Schick von Bestellung 1042 zwei Stück KAFFEE-500 mit DHL, Sendungsnummer 0034…“. Claude stimmt das mit dir ab und legt die Teillieferung an – mit Mail an den Kunden und Meldung an den Marktplatz wie im Admin. Ist damit alles raus, ist die Bestellung versendet und die Rechnung geht mit.
  `,
  faq: [
    {
      q: "Sieht der Käufer bei eBay jede Teillieferung?",
      a: "Ja. Bei einer Teillieferung bei eBay und Amazon meldet wawisys jede Sendung einzeln mit ihren Artikeln und der Sendungsnummer, eBay zeigt sie dem Käufer als eigenes Paket.",
    },
    {
      q: "Was passiert bei Amazon ohne Sendungsnummer?",
      a: "Dann meldet wawisys diese Sendung nicht, schreibt einen Hinweis in die Bestellung, und du bestätigst sie selbst in Seller Central.",
    },
    {
      q: "Kann ich für jede Teillieferung ein eigenes Etikett drucken?",
      a: "Ja. Mit Sendcloud oder DHL erstellt wawisys auf Wunsch ein Etikett nur für das Paket, mit dem Gewicht der eingetragenen Mengen.",
    },
  ],
  related: ["teillieferung-im-online-shop", "ebay-anbindung", "amazon-anbindung"],
} satisfies BlogPost;
