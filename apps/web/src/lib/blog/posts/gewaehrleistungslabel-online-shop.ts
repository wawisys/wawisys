import type { BlogPost } from "../types";

export default {
  slug: "gewaehrleistungslabel-online-shop",
  title: "Gewährleistungslabel im Online-Shop: die EU-Mitteilung ist eingebaut",
  seoTitle: "Gewährleistungslabel: Pflicht im Online-Shop",
  description:
    "Das Gewährleistungslabel der EU ist seit 27.09.2026 Pflicht im Online-Shop. wawisys zeigt es automatisch am Artikel, in der Kasse und in der Bestellmail.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: [
    "Gewährleistungslabel",
    "EU-Mitteilung Gewährleistung",
    "gesetzliche Gewährleistung Online-Shop",
    "Durchführungsverordnung 2025/1960",
  ],
  answer:
    "Das Gewährleistungslabel ist die EU-weit einheitliche Mitteilung über die gesetzliche Gewährleistung. Wer Waren an Verbraucher verkauft, muss sie seit dem 27. September 2026 vor dem Kauf gut sichtbar zeigen. In wawisys erscheint sie von selbst: am Artikel, in der Kasse, in der Fußzeile und als Anhang der Bestellbestätigung.",
  body: `
    Aussehen und Text der Mitteilung gibt die [Durchführungsverordnung (EU) 2025/1960](https://eur-lex.europa.eu/eli/reg_impl/2025/1960/oj?locale=de) vor. Verändern darf man daran nichts, und im Online-Shop muss sie farbig sein. wawisys verwendet deshalb die deutsche Originaldatei der EU-Kommission.

    ## Wo zeigt der Shop das Gewährleistungslabel?

    - **Am Artikel:** Unter dem Preis steht „Deine gesetzlichen Gewährleistungsrechte“. Ein Klick öffnet die vollständige Mitteilung.
    - **In der Kasse:** Derselbe Satz steht vor dem Bestellknopf.
    - **In der Fußzeile:** Der Link führt auf eine eigene Seite unter /gewaehrleistung.
    - **In der Bestellbestätigung:** Die Mitteilung hängt als PDF an.

    Auf dem Handy lässt sie sich vergrößern. Der Link zum EU-Portal, auf das auch der QR-Code zeigt, ist überall anklickbar.

    ## Muss ich etwas einstellen?

    Nein. Das Gewährleistungslabel ist in jedem Shop aktiv und lässt sich nicht ausblenden. Reine Mitgliedschaften und Downloads ohne Versand zeigen es nicht, denn es gilt für Waren. Um AGB und Datenschutzerklärung kümmerst du dich weiter selbst, siehe [Online-Shop eröffnen](/blog/shop-eroeffnen).

    ## Was ist mit dem GARAN-Label?

    Das ist eine zweite, eigene Kennzeichnung. Du brauchst sie, wenn ein Hersteller für die ganze Ware kostenlos mehr als zwei Jahre Haltbarkeit garantiert und dir das mitteilt. Sie gehört zum einzelnen Artikel und nennt Hersteller, Modell und Dauer. wawisys erzeugt sie noch nicht. Betrifft es dich, sprich die Darstellung mit deinem Rechtstexte-Dienst ab.

    Mehr Text rund um den Artikel, etwa zu Pflege und Einsatz, passt gut auf [Inhaltsseiten](/blog/inhaltsseiten-und-weiterleitungen). wawisys liefert keine Rechtsberatung.
  `,
  faq: [
    {
      q: "Kann ich Text oder Farben des Labels anpassen?",
      a: "Nein. Die Verordnung erlaubt keine Änderungen. Das Gewährleistungslabel sieht deshalb in jedem Shop gleich aus, unabhängig von deinem Design.",
    },
    {
      q: "Was passiert mit meiner eigenen Seite unter /gewaehrleistung?",
      a: "Diese Adresse belegt jetzt die EU-Mitteilung. Deine Seite bleibt erhalten und ist unter /seite/gewaehrleistung erreichbar.",
    },
  ],
  related: ["shop-eroeffnen", "inhaltsseiten-und-weiterleitungen"],
} satisfies BlogPost;
