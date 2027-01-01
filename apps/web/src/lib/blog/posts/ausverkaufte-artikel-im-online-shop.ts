import type { BlogPost } from "../types";

export default {
  slug: "ausverkaufte-artikel-im-online-shop",
  title: "Ausverkaufte Artikel im Online-Shop: eine Mail, sobald die Ware wieder da ist",
  seoTitle: "Ausverkaufte Artikel: Mail „Wieder da“ – wawisys",
  description:
    "Ausverkaufte Artikel müssen keine verlorenen Verkäufe sein: Kunden hinterlassen ihre Mailadresse und bekommen genau eine Mail, sobald die Ware wieder da ist.",
  date: "2027-01-01",
  kind: "Neu",
  keywords: [
    "ausverkaufte Artikel",
    "Mail wenn Artikel wieder verfügbar",
    "Benachrichtigung bei Verfügbarkeit",
    "Warteliste Online-Shop",
  ],
  answer:
    "Ausverkaufte Artikel zeigen in wawisys auf Wunsch ein kleines Formular: Der Kunde trägt seine Mailadresse ein und bestätigt sie per Link. Sobald du Ware einbuchst, bekommt er automatisch genau eine Mail „Wieder da“ mit dem Link zum Artikel. Danach ist seine Adresse gelöscht. Du siehst am Artikel und im Bestellvorschlag, wie viele warten.",
  body: `
    Jemand sucht genau deinen Artikel, findet ihn und liest „Ausverkauft“. Ohne Warteliste bleibt nur, später auf gut Glück noch einmal nachzusehen. Die meisten kaufen dann woanders. So kosten ausverkaufte Artikel doppelt: den Verkauf und das Wissen, dass jemand kaufen wollte.

    ## Was passiert, wenn ausverkaufte Artikel wieder da sind?

    Der Kunde trägt sich direkt am ausverkauften Artikel ein, bei Varianten genau für seine Größe oder Farbe. Er bekommt eine Mail mit einem Link und bestätigt mit einem Knopf. Erst danach steht er auf der Warteliste.

    Buchst du Ware ein, schaut wawisys jede Minute nach, wer darauf wartet, und verschickt die Mail „Wieder da“. Der Link darin öffnet den Artikel mit der passenden Variante. Es ist egal, woher der Bestand kommt: Wareneingang, Einkauf, Import, Storno oder Rücksendung. Bei [Sets](/blog/sets-und-stuecklisten) zählt, ob alle Teile wieder reichen.

    Ist die Ware schon wieder weg, bevor die Mail rausgeht, wartet der Kunde einfach weiter. Reserviert ist der Artikel mit dem Eintrag nicht, das steht auch im Shop.

    ## Wie schalte ich die Mail ein?

    1. Unter Einstellungen → „Lager“ den Abschnitt „Mail „Wieder da““ öffnen.
    2. „An ausverkauften Artikeln anbieten“ anhaken und speichern.
    3. Den Baustein für die Datenschutzerklärung in deine Rechtstexte übernehmen und bei Bedarf prüfen lassen.

    Von Haus aus ist die Funktion aus. So erscheint in deinem Shop kein neues Formular, bevor deine Datenschutzerklärung dazu passt.

    ## Woran erkenne ich, was ich nachbestellen sollte?

    In der Artikelliste und am Artikel steht, wie viele Kunden warten, am Artikel sogar je Variante. Auch der [Bestellvorschlag](/blog/bestellvorschlag-aus-abverkauf) zeigt die Zahl neben der vorgeschlagenen Menge. Namen und Adressen siehst du nicht, nur die Anzahl. Zusammen mit der [Merkliste](/blog/merkliste-im-online-shop) weißt du so, welche ausverkauften Artikel wirklich gefragt sind.

    ## Was geschieht mit den Mailadressen?

    Jede Adresse dient nur dieser einen Mail. Nach dem Versand löscht wawisys sie. Unbestätigte Einträge verschwinden nach 7 Tagen, und kommt ein Artikel nie wieder, ist nach 12 Monaten Schluss. Austragen geht jederzeit über den Link in der Bestätigungsmail. In den [Newsletter](/blog/newsletter-double-opt-in) kommt dadurch niemand.
  `,
  faq: [
    {
      q: "Bekommen Kunden für ausverkaufte Artikel mehrere Mails?",
      a: "Nein. Nach der Bestätigung gibt es genau eine Mail, sobald der Artikel wieder lieferbar ist. Danach ist der Eintrag gelöscht.",
    },
    {
      q: "Braucht der Kunde ein Kundenkonto?",
      a: "Nein. Eine Mailadresse reicht, bestätigt wird sie über den Link in der Mail. Das klappt für Gäste und für Kunden mit Konto.",
    },
    {
      q: "Darf ich die Adressen für Werbung nutzen?",
      a: "Nein. Die Einwilligung gilt nur für die eine Nachricht zu diesem Artikel. Deshalb zeigt wawisys dir die Adressen auch nicht an.",
    },
  ],
  related: [
    "merkliste-im-online-shop",
    "bestellvorschlag-aus-abverkauf",
    "lager-und-mindestbestand",
  ],
} satisfies BlogPost;
