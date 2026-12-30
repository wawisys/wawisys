import type { BlogPost } from "../types";

export default {
  slug: "einkauf-und-wareneingang",
  title: "Einkauf in der Warenwirtschaft: Bestellvorschlag, Lieferantenbestellung und Wareneingang",
  seoTitle: "Einkauf: Bestellvorschlag, Bestellung, Wareneingang",
  description:
    "Einkauf in wawisys: Lieferanten mit Einkaufspreis, Bestellvorschlag ab Mindestbestand, Bestellung per E-Mail und Wareneingang, auch in Teilen.",
  date: "2026-12-21",
  updated: "2026-12-26",
  kind: "Neu",
  keywords: [
    "Wareneingang",
    "Bestellvorschlag",
    "Einkauf Warenwirtschaft",
    "Wareneingang buchen",
    "Lieferantenbestellung",
    "Nachbestellen",
  ],
  answer:
    "Der Einkauf in wawisys führt vom Mindestbestand zur Lieferantenbestellung: Du ordnest Artikeln Lieferanten mit Einkaufspreis zu, der Bestellvorschlag zeigt, was nachbestellt werden muss, und daraus wird mit einem Tipp eine Bestellung per E-Mail. Kommt die Ware, buchst du den Wareneingang gegen die Bestellung – auch Teillieferungen.",
  body: `
    Nachbestellen nach Gefühl führt zu leeren Regalen oder zu viel gebundenem Geld. Der Einkauf in wawisys rechnet aus Mindestbestand, Zielbestand und offenen Bestellungen, was wirklich fehlt.

    ## Wie lege ich Lieferanten an?

    1. Unter „Einkauf“ → „Lieferanten“ → „Neuer Lieferant“ Name, E-Mail für Bestellungen, Kundennummer und Lieferzeit eintragen.
    2. Beim Lieferanten unter „Artikel zuordnen“ einen Artikel wählen, die Artikelnummer beim Lieferanten, „EK netto“ und die Mindestmenge eintragen.

    Mit mehreren Lieferanten für einen Artikel bestimmt „Hauptlieferant“, bei wem er im Vorschlag landet. Viele Artikel auf einmal ordnest du per Tabelle zu – wie das geht, steht unter [Lieferanten importieren](/blog/lieferanten-importieren).

    ## Wie entsteht der Bestellvorschlag?

    Vorgeschlagen wird, was bis zum Eintreffen neuer Ware nicht mehr reicht. Seit Dezember rechnet wawisys dafür mit dem Abverkauf der letzten 90 Tage und den kommenden Abo-Lieferungen, mit dem [Mindestbestand](/blog/lager-und-mindestbestand) als Puffer – wie das genau geht, steht im Beitrag [Bestellvorschlag aus Abverkauf und Abo](/blog/bestellvorschlag-aus-abverkauf). Ohne Verkäufe gilt die einfache Regel: am oder unter dem Mindestbestand, aufgefüllt bis „Auffüllen bis“, sonst bis zum doppelten Mindestbestand. Schon Bestelltes, auch Entwürfe, wird abgezogen, und die Mindestmenge des Lieferanten wird aufgerundet. [Sets](/blog/sets-und-stuecklisten) werden nicht eingekauft, nur ihre Inhalte.

    ## Wie bestelle ich beim Lieferanten?

    1. Unter „Einkauf“ → „Bestellvorschlag“ die Mengen prüfen und je Lieferant „Bestellung anlegen“ tippen – es entsteht ein Entwurf.
    2. Im Entwurf Positionen ändern oder ergänzen.
    3. Mit „Per E-Mail bestellen“ die fertige Mail öffnen und „Als bestellt markieren“ tippen.

    ## Wie buche ich den Wareneingang?

    Bei der Bestellung unter „Wareneingang“ die gelieferten Mengen eintragen und „Wareneingang buchen“ tippen. Bei mehreren Lagern wählst du das Ziel-Lager. Im Lagerjournal steht die Buchung als „Wareneingang EK-…“.

    ## Was ist mit Teillieferungen?

    Die gehen: Die Bestellung steht dann auf „Teilweise geliefert“. Kommt der Rest nicht mehr, tippst du „Rest nicht mehr erwarten“. Mehr als bestellt einzubuchen geht auch.

    ## Wer darf was?

    Ansehen dürfen die Rollen Lager und Buchhaltung; den Wareneingang bucht, wer Bestand buchen darf. Lieferanten und Bestellungen legen Inhaber und Verwaltung an – siehe [Team und Rollen](/blog/rollen-und-rechte). Für Abo-Händler hilft zusätzlich die Bestandsprognose aus der [Abo-Auswertung](/blog/abo-kennzahlen).
  `,
  faq: [
    {
      q: "Wie berechnet wawisys die vorgeschlagene Bestellmenge?",
      a: "Aus dem Abverkauf der letzten 90 Tage und den Abo-Lieferungen für Lieferzeit plus Reichweite, mit dem Mindestbestand als Puffer und mindestens bis „Auffüllen bis“. Bereits Bestelltes wird abgezogen, aufgerundet auf die Mindestmenge des Lieferanten.",
    },
    {
      q: "Kann ich Teillieferungen buchen?",
      a: "Ja. Beim Wareneingang buchst du die gelieferten Mengen; die Bestellung steht dann auf „Teilweise geliefert“, und mit „Rest nicht mehr erwarten“ schließt du sie ab.",
    },
    {
      q: "Schickt wawisys die Bestellung an den Lieferanten?",
      a: "Ja. „An Lieferanten senden“ schickt die Bestellung mit PDF im Namen deiner Firma, Antworten landen in deinem Postfach. Wer lieber selbst schickt, öffnet mit „Aus eigenem Postfach bestellen“ eine fertige Mail.",
    },
  ],
  related: [
    "barcodescanner-im-lager",
    "lieferanten-importieren",
    "marge-berechnen",
    "lager-und-mindestbestand",
    "sets-und-stuecklisten",
    "abo-kennzahlen",
  ],
} satisfies BlogPost;
