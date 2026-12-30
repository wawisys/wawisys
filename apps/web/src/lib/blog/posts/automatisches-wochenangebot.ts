import type { BlogPost } from "../types";

export default {
  slug: "automatisches-wochenangebot",
  title: "Automatisches Wochenangebot – vom MHD-Vorschlag bis zur Mail, mit Prüfung",
  seoTitle: "Automatisches Wochenangebot mit Prüfung – wawisys",
  description:
    "Ein automatisches Wochenangebot geht live, prüft die Shopseite, schickt erst dann die Angebotsmail und endet nach einer Woche – mit Ergebnis im Protokoll.",
  date: "2026-12-28",
  kind: "Neu",
  keywords: ["automatisches Wochenangebot", "Wochenangebot", "Prüfung der Shopseite", "Notstopp"],
  answer:
    "Ein automatisches Wochenangebot in wawisys bereitet mittwochs ein Angebot für eine Charge mit kurzem MHD vor und schaltet es donnerstags live. Danach prüft es die Shopseite wie ein Kunde und schickt erst dann die Angebotsmail. Nach einer Woche endet das Angebot, das Ergebnis mit verkauften Stücken, Umsatz und Rest steht im Protokoll.",
  body: `
    Das [MHD-Wochenangebot](/blog/mhd-wochenangebot) wählt jede Woche nach festen Regeln eine Charge, das [Angebotsbanner](/blog/angebotsbanner-auf-der-startseite) zeigt sie auf der Startseite, die [Angebotsmail](/blog/angebotsmail-ueber-eigenen-mailserver) bringt sie ins Postfach. Jetzt laufen alle Schritte von selbst nacheinander ab: Daraus ist ein automatisches Wochenangebot geworden.

    ## Wie läuft ein automatisches Wochenangebot ab?

    Mittwoch um 8 Uhr wählt der Automat die Charge, rechnet den Preis und schreibt die Texte. Donnerstag um 8 Uhr gehen Angebot und Banner live. Gleich danach ruft wawisys die Artikelseite und die Startseite ab, so wie ein Kunde sie sieht. Um 10 Uhr geht die Angebotsmail an deine bestätigten Abonnenten. Am Mittwoch darauf um 23:59 Uhr endet das Angebot, und der nächste Lauf beginnt. Alle Zeiten stellst du selbst ein.

    Endet das Angebot früher, weil die Charge ausverkauft ist, verschwindet das Banner sofort. Wer die Mail noch nicht bekommen hat, bekommt sie dann nicht mehr. Gibt es in einer Woche keine passende Charge, passiert nichts außer einem Eintrag im Protokoll.

    ## Was prüft wawisys nach dem Livegang?

    Auf der Artikelseite muss der Preis von heute mit dem Rabatt stehen, dazu der Hinweis auf das MHD, und der Knopf „In den Warenkorb“ muss gehen. Auf der Startseite muss das Banner mit dem Link zum Angebot stehen. Erst wenn alles stimmt, darf die Mail raus.

    Klappt die Prüfung auch nach drei Versuchen nicht, nimmt wawisys Angebot und Banner zurück und schickt keine Mail. Du bekommst eine Mail mit den Gründen, etwa einen gesperrten Kaufknopf oder einen Shop, der nicht erreichbar ist. So bekommt kein Kunde eine Mail zu einem Angebot, das er nicht kaufen kann.

    ## Was entscheidest du in der Vorschau?

    Die Vorschau zeigt Artikel, Preis, Banner und Mail. Dazu kommt der Auswahlgrund in Zahlen: wie viele Stück ohne Angebot voraussichtlich liegen blieben und welcher Warenwert das ist. Außerdem siehst du, wie viele Abonnenten die Mail bekommen. Mit „Freigeben“ läuft alles nach Plan. „Andere Charge“ nimmt die nächstbeste Charge mit neuen Texten und Bildern. „Diese Woche aussetzen“ heißt: diese Woche kein Angebot.

    Für den Start empfehlen wir: erst „Nur Vorschau“, dann vier Wochen „Mit Freigabe“, dann „Vollautomatisch“. Jederzeit stoppt der Notstopp „Alles anhalten“ offene Läufe, laufende Angebote und eine laufende Angebotsmail auf einmal. Fällt die KI aus, schreibt der Automat mit einem festen Standardtext weiter, Preis und Charge bleiben gleich. Fehlt ein geprüfter Mailserver, läuft das Angebot ohne Mail, und im Protokoll steht, warum.

    Am Ende jedes Laufs steht im Protokoll das Ergebnis: verkaufte Angebotsstücke, Umsatz, Rest der Charge und Abmeldungen vom Newsletter seit der Mail. Solange das Angebot läuft, zeigt die Übersicht die Zahlen bis jetzt.
  `,
  faq: [
    {
      q: "Wie lange läuft ein automatisches Wochenangebot?",
      a: "Eine Woche: vom Live-Tag bis zum Tag vor dem nächsten Live-Tag um 23:59 Uhr, standardmäßig von Donnerstag bis Mittwoch. Früher endet es, wenn die Charge ausverkauft ist.",
    },
    {
      q: "Was passiert, wenn die Shopseite nicht stimmt?",
      a: "Dann nimmt wawisys Angebot und Banner nach drei erfolglosen Prüfungen zurück, schickt keine Angebotsmail und meldet dir die Gründe per Mail.",
    },
    {
      q: "Kann ich die Angebotsmail auch selbst senden?",
      a: "Ja. In den Einstellungen des KI Automat schaltest du den automatischen Versand aus und sendest im Reiter „E-Mail“ von Hand.",
    },
  ],
  related: [
    "mhd-wochenangebot",
    "angebotsmail-ueber-eigenen-mailserver",
    "angebotsbanner-auf-der-startseite",
    "restposten-verkaufen",
  ],
} satisfies BlogPost;
