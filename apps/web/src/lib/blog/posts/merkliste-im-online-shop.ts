import type { BlogPost } from "../types";

export default {
  slug: "merkliste-im-online-shop",
  title: "Merkliste im Online-Shop – und „Erneut bestellen“ mit einem Klick",
  seoTitle: "Merkliste im Online-Shop mit wawisys",
  description:
    "Merkliste im Online-Shop mit wawisys: Kunden merken Artikel mit dem Herz, als Gast oder mit Konto auf jedem Gerät. Dazu „Erneut bestellen“ mit einem Klick.",
  date: "2026-12-25",
  kind: "Neu",
  keywords: ["Merkliste", "Wunschliste Online-Shop", "Erneut bestellen", "Nachbestellen"],
  answer:
    "Die Merkliste im Online-Shop von wawisys ist eingebaut: Kunden tippen auf das Herz an einem Artikel und finden ihn unter „Merkliste“ wieder. Das klappt ohne Konto im selben Browser und mit Konto auf jedem Gerät. Du siehst im Admin, wie oft jeder Artikel gemerkt ist. Dazu legt „Erneut bestellen“ eine frühere Bestellung mit einem Klick in den Warenkorb.",
  body: `
    Viele Kunden kaufen nicht beim ersten Besuch. Sie stöbern, vergleichen und kommen später wieder, oft auf einem anderen Gerät. Ohne Merkliste suchen sie den Artikel dann noch einmal oder gar nicht mehr. Und wer regelmäßig dasselbe kauft, Kaffee, Futter oder Verbrauchsmaterial, klickt jedes Mal alles neu in den Korb.

    ## Wie funktioniert die Merkliste im Online-Shop?

    Auf jeder Artikelkachel und neben dem Titel auf der Produktseite sitzt ein Herz. Ein Tipp merkt den Artikel, ein zweiter nimmt ihn wieder heraus. Oben in der Kopfzeile steht das Herz mit der Anzahl, dahinter die Seite „Merkliste“ mit allen gemerkten Artikeln zu den aktuellen Preisen. Wer angemeldet ist, sieht dort auch seine [B2B-Preise](/blog/b2b-preise-im-online-shop).

    Ohne Konto liegt die Merkliste im Browser, wie der Warenkorb. Dafür reicht ein technisch notwendiges Cookie, eine Einwilligung braucht es nicht. Mit [Kundenkonto](/blog/kundenkonto-im-online-shop) ist die Merkliste auf jedem Gerät da. Meldet sich ein Gast an, wandern seine gemerkten Artikel ins Konto. Nichts geht verloren und nichts steht doppelt da.

    Nicht mehr erhältliche Artikel verschwinden still von der Merkliste. Gast-Listen, die ein halbes Jahr niemand angefasst hat, löscht wawisys von selbst. Schließt ein Kunde sein Konto, geht die Merkliste mit.

    ## Was sehe ich als Händler von der Merkliste?

    In der Artikelliste gibt es die Spalte „Gemerkt“ und die Sortierung „Am häufigsten gemerkt“. Am Artikel steht, wie oft er im Shop auf einer Merkliste liegt. So siehst du vor dem Nachbestellen, was gefragt ist. Für [ausverkaufte Artikel](/blog/ausverkaufte-artikel-im-online-shop) gibt es dazu die Mail „Wieder da“. Namen siehst du nicht, nur die Anzahl.

    ## Wie funktioniert „Erneut bestellen“?

    Im Kundenkonto steht unter jeder Bestellung der Knopf „Erneut bestellen“. Auf der Bestellseite aus der Bestätigungsmail steht er ebenfalls. Ein Tipp legt alle Artikel dieser Bestellung zu heutigen Preisen in den Warenkorb und öffnet ihn. Der Kunde prüft nur noch und geht zur Kasse.

    Ist etwas ausverkauft oder nicht mehr im Sortiment, nennt der Shop es direkt darunter. Ist weniger auf Lager als damals, kommt die verfügbare Menge in den Korb, mit Hinweis. Abo-Artikel bleiben draußen, denn das [Abo](/blog/abos-verkaufen) läuft ja weiter.
  `,
  faq: [
    {
      q: "Braucht die Merkliste eine Einwilligung im Cookie-Banner?",
      a: "Nein. Die Merkliste speichert nur, was der Kunde selbst merkt, in einem technisch notwendigen Cookie wie der Warenkorb. Mit Kundenkonto liegt sie am Konto.",
    },
    {
      q: "Sehe ich, wer welchen Artikel gemerkt hat?",
      a: "Nein. Im Admin steht nur die Anzahl je Artikel, damit du die Nachfrage erkennst. Wer etwas gemerkt hat, bleibt beim Kunden.",
    },
    {
      q: "Gilt bei „Erneut bestellen“ der alte Preis?",
      a: "Nein. Die Artikel kommen zu heutigen Preisen in den Warenkorb, mit Gruppen- und Mitgliederpreisen, falls sie gelten. Der Kunde sieht alles vor der Kasse.",
    },
  ],
  related: ["kundenkonto-im-online-shop", "b2b-preise-im-online-shop", "abos-verkaufen"],
} satisfies BlogPost;
