import type { BlogPost } from "../types";

export default {
  slug: "mhd-ware-verkaufen",
  title: "MHD-Ware verkaufen – Angebot je Charge mit fallendem Preis",
  seoTitle: "MHD-Ware verkaufen mit Angebot je Charge – wawisys",
  description:
    "MHD-Ware verkaufen, bevor sie abläuft: ein Angebot für genau eine Charge, Rabatt in Stufen nach Restlaufzeit, mit Grund im Shop und automatischem Ende.",
  date: "2026-12-27",
  kind: "Neu",
  keywords: [
    "MHD-Ware verkaufen",
    "Ware mit kurzem MHD",
    "Angebot je Charge",
    "Rabatt nach Restlaufzeit",
  ],
  answer:
    "MHD-Ware verkaufen geht in wawisys jetzt mit einem Angebot für genau eine Charge: Du startest es an der Charge, der Rabatt steigt in Stufen, je näher das MHD rückt, zum Beispiel 20, 30 und 50 Prozent. Der Shop zeigt die Charge neben der normalen Ware mit Grund und Datum, und am letzten Verkaufstag endet das Angebot von selbst.",
  body: `
    Kekse, Kaffee oder Tee mit nahem Mindesthaltbarkeitsdatum stehen oft im Lager, bis es zu spät ist. Bisher konntest du in wawisys nur den Preis des ganzen Artikels senken, dann wurde auch die frische Ware billiger. Jetzt kannst du MHD-Ware verkaufen, ohne den normalen Preis anzufassen: Das Angebot gilt nur für die eine Charge.

    ## Wie kann ich MHD-Ware verkaufen, ohne den normalen Preis zu senken?

    1. Im Lagerjournal des Artikels die Charge mit dem kurzen MHD öffnen.
    2. Unter „Angebot für diese Charge“ die Stufen prüfen. Vorgabe: 20 % ab Start, 30 % ab 30 Tagen vor dem MHD, 50 % ab 24 Tagen.
    3. Das Ende festlegen. Vorgabe: 17 Tage vor dem MHD, damit der Kunde nach dem Versand noch genug Zeit hat.
    4. „Angebot starten“ tippen.

    Neben jeder Stufe steht der Preis, den der Kunde zahlt, etwa „2,79 € statt 3,49 €“. Gerundet wird immer zugunsten des Kunden auf volle Cent nach unten. Ein Angebot geht für eine freie Charge mit MHD und Bestand in einem Shop-Lager. Ware mit Verbrauchsdatum bleibt außen vor, und je Artikel läuft höchstens ein Angebot.

    ## Was sieht der Kunde im Shop?

    Auf der Artikelseite stehen zwei Möglichkeiten: „Normale Ware“ mit dem MHD der frischen Charge und „Angebot −20 %“ mit MHD und den Stück, die noch da sind. Der Grund steht direkt beim Preis, zum Beispiel „20 % günstiger, weil das MHD am 05.02.2027 abläuft“. Den [Grundpreis](/blog/grundpreis-im-onlineshop) rechnet der Shop auch zum Angebotspreis. Ein Link mit „?angebot=1“ wählt das Angebot gleich vor.

    Im Warenkorb ist das Angebot eine eigene Position. In Bestellung, Rechnung und Packliste steht „Angebot, MHD …“, und verkauft wird genau aus dieser Charge. So bleibt die [Rückverfolgung](/blog/rueckruf-einer-charge) stimmig.

    ## Was passiert, wenn sich der Preis ändert oder das Angebot endet?

    Die ganze Charge ist reserviert: Normale Bestellungen, Abos, Sets und Marktplätze nehmen sie nicht mehr. Steigt der Rabatt auf die nächste Stufe, während die Ware im Warenkorb liegt, muss der Kunde den neuen Preis bestätigen. Endet das Angebot, sperrt der Warenkorb die Position, bis der Kunde sie entfernt oder zum normalen Preis nimmt. Die Kasse bucht nie einen Preis, den der Kunde nicht gesehen hat.

    Das Angebot endet von selbst am letzten Verkaufstag oder wenn die Charge leer ist. Du kannst es auch an der Charge mit „Angebot beenden“ stoppen. Dann zählt die Charge sofort wieder als normale Ware. Soll wawisys die Charge jede Woche selbst vorschlagen, hilft das [MHD-Wochenangebot](/blog/mhd-wochenangebot). Wie Chargen und MHD in wawisys zusammenspielen, steht unter [Chargen und MHD](/blog/chargen-und-mhd).
  `,
  faq: [
    {
      q: "Wird beim MHD-Ware verkaufen auch die frische Ware billiger?",
      a: "Nein. Beim MHD-Ware verkaufen mit wawisys gilt der Rabatt nur für die eine Charge; die übrige Ware bleibt beim normalen Preis.",
    },
    {
      q: "Kann ich die Rabattstufen selbst festlegen?",
      a: "Ja. Bis zu drei Stufen mit Prozent und Tagen vor dem MHD, dazu das Ende in Tagen vor dem MHD. Vorgabe sind 20, 30 und 50 Prozent und 17 Tage.",
    },
    {
      q: "Was passiert mit Ware im Warenkorb, wenn das Angebot endet?",
      a: "Die Position lässt sich nicht mehr bestellen. Der Kunde entfernt sie oder nimmt sie mit einem Tipp zum normalen Preis.",
    },
  ],
  related: [
    "chargen-und-mhd",
    "mhd-wochenangebot",
    "grundpreis-im-onlineshop",
    "rueckruf-einer-charge",
  ],
} satisfies BlogPost;
