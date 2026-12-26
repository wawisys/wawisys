import type { BlogPost } from "../types";

export default {
  slug: "marge-berechnen",
  title: "Marge berechnen im Online-Shop: Rohertrag je Artikel, Bestellung an Lieferanten als PDF",
  seoTitle: "Marge berechnen im Online-Shop mit wawisys",
  description:
    "Marge berechnen ohne Tabelle: wawisys merkt sich den Einkaufspreis je Verkauf, zeigt Rohertrag je Artikel und schickt Bestellungen als PDF an Lieferanten.",
  date: "2026-12-25",
  kind: "Neu",
  keywords: [
    "Marge berechnen",
    "Rohertrag berechnen",
    "Bestellung an Lieferanten PDF",
    "Lagerwert Inventur",
    "Wareneinsatz Online-Shop",
  ],
  answer:
    "Marge berechnen geht in wawisys ohne Tabelle: Bei jedem Verkauf merkt sich wawisys den Einkaufspreis des Artikels. Unter Bestellungen → Auswertung stehen dann Umsatz netto, Wareneinsatz, Rohertrag und Marge für 7, 30 oder 90 Tage, mit Rabatten und Rücksendungen verrechnet. Dazu schickt wawisys Bestellungen als PDF an deine Lieferanten und rechnet den Lagerwert zum Stichtag für die Inventur aus.",
  body: `
    Umsatz allein sagt wenig. Erst wenn du weißt, was dich die Ware gekostet hat, siehst du, was dir bleibt. Den Einkaufspreis kennt wawisys schon aus dem [Einkauf](/blog/einkauf-und-wareneingang). Ab jetzt rechnet wawisys damit, und du kannst die Marge berechnen lassen, statt Listen zu pflegen.

    ## Wie kann ich mit wawisys die Marge berechnen?

    Jede Position einer Bestellung merkt sich beim Kauf den Einkaufspreis netto. Er kommt vom Hauptlieferanten des Artikels, sonst vom letzten Wareneingang mit Preis. Ändert sich der Preis später, bleiben die alten Zahlen richtig. Für ein [Set](/blog/sets-und-stuecklisten) oder eine Abo-Box zählt die Summe der Inhalte.

    Unter Bestellungen → Auswertung wählst du 7, 30 oder 90 Tage oder einen eigenen Zeitraum. Dort steht:

    - **Umsatz netto:** ohne Umsatzsteuer und Versandkosten, Rabattcodes abgezogen.
    - **Wareneinsatz:** Einkaufspreis × verkaufte Menge.
    - **Rohertrag und Marge:** was nach dem Wareneinsatz bleibt, in Euro und in Prozent vom Umsatz.
    - **Vergleich** mit dem gleich langen Zeitraum davor.

    Darunter stehen die Artikel mit dem höchsten und dem niedrigsten Rohertrag. So siehst du, welcher Artikel viel umsetzt, aber kaum etwas einbringt. Eine [Rücksendung](/blog/gutschrift-bei-ruecksendung) mindert den Umsatz. Kommt die Ware zurück ins Lager, sinkt auch der Wareneinsatz. Fehlt einem Artikel der Einkaufspreis, steht er unter „Verkauft ohne Einkaufspreis“. Er fließt dann nicht in die Marge ein, statt sie zu schönen.

    Auf dem Dashboard zeigt eine Kachel den Rohertrag der letzten 30 Tage. Fragst du Claude nach dem Umsatz, nennt es den Rohertrag mit. Einkaufspreise und Marge sehen nur Inhaber, Verwaltung und Buchhaltung, Versand und Kundenservice nicht.

    ## Was ist mit Bestellungen von vor dem Update?

    Ältere Bestellungen haben beim Update einmalig den Einkaufspreis von diesem Tag bekommen. Die Auswertung kennzeichnet sie als „EK geschätzt“. Neue Bestellungen halten den Preis beim Kauf fest.

    ## Wie geht die Bestellung an den Lieferanten raus?

    Die Bestellung beim Lieferanten gibt es jetzt als PDF. Es enthält die Anschrift des Lieferanten, deine Kundennummer dort, den Liefertermin und die Lieferanschrift. Dazu kommen die Artikelnummern beider Seiten, Mengen und Einkaufspreise. Die Preise kannst du je Bestellung ausblenden.

    Mit „An Lieferanten senden“ schickt wawisys die Mail mit dem PDF im Anhang. Antworten gehen an deine Firmenadresse, die auch eine Kopie bekommt. Der Entwurf steht danach auf „Bestellt“. Wer lieber aus dem eigenen Postfach schreibt, öffnet wie bisher eine fertige Mail.

    ## Was bringt der Lagerwert zum Stichtag?

    Zur Inventur fragt der Steuerberater nach dem Wert der Ware im Lager. Unter Einkauf → Lagerwert wählst du einen Tag, etwa den 31.12. wawisys rechnet den Bestand an diesem Tag aus dem Lagerjournal zurück und multipliziert ihn mit dem Einkaufspreis netto, der an diesem Tag galt – mehr dazu unter [Lagerwert zum Stichtag](/blog/lagerwert-zum-stichtag). Das Ergebnis lädst du als CSV oder PDF herunter. Ware in Lagern, die nicht im Shop verkaufen, und abgelaufene [Chargen](/blog/chargen-und-mhd) zählen mit, denn sie liegen ja da.

    Den Einkauf selbst bucht der Steuerberater aus den Rechnungen deiner Lieferanten. Deshalb steht er nicht im [DATEV-Export](/blog/datev-export), sonst wäre er doppelt gebucht.
  `,
  faq: [
    {
      q: "Kann ich die Marge berechnen, wenn nicht jeder Artikel einen Einkaufspreis hat?",
      a: "Ja. Die Marge zählt nur Artikel mit Einkaufspreis, der Umsatz ohne Einkaufspreis steht getrennt daneben. Trägst du den Preis nach, zählen die Verkäufe ab dann mit.",
    },
    {
      q: "Zählen Versandkosten in den Rohertrag?",
      a: "Nein. Umsatz und Rohertrag beziehen sich auf die Ware, netto und ohne Versandkosten.",
    },
    {
      q: "Mit welchem Preis bewertet wawisys den Lagerwert?",
      a: "Mit dem Einkaufspreis netto, der am Stichtag galt: vom Hauptlieferanten, sonst vom letzten Wareneingang. Artikel ohne Einkaufspreis stehen in der Liste, zählen aber nicht im Wert.",
    },
  ],
  related: [
    "lagerwert-zum-stichtag",
    "einkauf-und-wareneingang",
    "datev-export",
    "lager-und-mindestbestand",
  ],
} satisfies BlogPost;
