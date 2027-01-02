import type { BlogPost } from "../types";

export default {
  slug: "automatisch-nachbestellen",
  title: "Automatisch nachbestellen: Bestellung per Mail, sobald der Mindestbestand erreicht ist",
  seoTitle: "Automatisch nachbestellen mit wawisys",
  description:
    "Automatisch nachbestellen mit wawisys: Mindestbestand und feste Menge je Artikel festlegen, die Bestellung geht per Mail mit PDF an deinen Lieferanten.",
  date: "2027-01-02",
  kind: "Neu",
  keywords: ["Automatisch nachbestellen", "Mindestbestand", "Lieferant", "Bestellmail"],
  answer:
    "Automatisch nachbestellen heißt in wawisys: Du legst je Artikel einen Mindestbestand, eine feste Menge und den Lieferanten fest. Einmal am Tag prüft der KI Automat den Bestand. Ist die Grenze erreicht, legt er die Bestellung an. Je Regel wählst du, ob sie sofort per Mail rausgeht oder erst auf deine Freigabe wartet.",
  body: `
    Manche Artikel laufen so gleichmäßig, dass du immer dieselbe Menge bestellst: 20 Beutel Kaffee, 200 Kartons, 50 Filter. Trotzdem muss jemand daran denken. Diese Artikel kannst du jetzt automatisch nachbestellen lassen.

    ## Wie kann ich automatisch nachbestellen?

    1. Beim Lieferanten die E-Mail-Adresse für Bestellungen eintragen.
    2. Unter KI Automat → „Nachbestellen“ den Artikel suchen und eine Regel anlegen.
    3. Mindestbestand, Bestellmenge und Lieferant eintragen.
    4. Wählen, ob die Bestellung erst auf deine Freigabe wartet oder sofort rausgeht.
    5. Nachbestellen einschalten und die Uhrzeit festlegen.

    Ein Beispiel: Von einer Kaffeesorte sollen nie weniger als 5 Beutel da sein. Fällt der Bestand auf 5, bestellt wawisys bei der nächsten Prüfung 20 Stück.

    ## Was steht in der Mail an den Lieferanten?

    Die Artikel mit Menge und der Artikelnummer deines Lieferanten, dazu deine Kundennummer und die Bestellung als PDF. Den Text änderst du in einer Vorlage mit Platzhaltern. Sie gilt für alle Lieferanten, und für einzelne kannst du eine eigene schreiben. Eine Kopie geht an deine Firmenadresse.

    Brauchen mehrere Artikel desselben Lieferanten Nachschub, kommen sie zusammen in eine Bestellung.

    ## Kann aus Versehen doppelt bestellt werden?

    Solange für einen Artikel eine Bestellung offen ist, folgt keine zweite. Das gilt auch für Bestellungen, die du von Hand angelegt hast. Erst wenn die Ware eingebucht oder die Bestellung storniert ist, zählt der Artikel wieder mit.

    Eine Bestellung ist verbindlich, und die Regel ist nur so gut wie dein Bestand. Deshalb ist „Erst freigeben“ voreingestellt: Du bekommst eine Mail, siehst die Bestellung an und schickst sie selbst ab. Auf „Sofort senden“ stellst du, was sich bewährt hat.

    ## Feste Menge oder Bestellvorschlag?

    Die feste Menge passt zu Artikeln mit gleichmäßigem Verkauf. Schwankt die Nachfrage, hilft der [Bestellvorschlag aus Abverkauf](/blog/bestellvorschlag-aus-abverkauf): Er rechnet Verkäufe, Abos und Lieferzeit ein, und du entscheidest über die Menge. Beides geht nebeneinander. Wie du Lieferanten anlegst und Ware einbuchst, steht unter [Einkauf und Wareneingang](/blog/einkauf-und-wareneingang).
  `,
  faq: [
    {
      q: "Wann wird beim automatisch Nachbestellen geprüft?",
      a: "Einmal am Tag ab der Uhrzeit, die du einstellst. Vorgegeben ist 7 Uhr. Mit „Jetzt prüfen“ geht es auch sofort.",
    },
    {
      q: "Was passiert, wenn die Mail nicht rausgeht?",
      a: "Die Bestellung bleibt als Entwurf stehen, und wawisys schreibt dir, woran es lag. Du kannst sie danach selbst abschicken.",
    },
    {
      q: "Kann ich alles auf einmal stoppen?",
      a: "Ja. „Alles anhalten“ im KI Automat stoppt auch das Nachbestellen. Einzelne Regeln lassen sich ebenfalls ausschalten.",
    },
  ],
  related: [
    "bestellvorschlag-aus-abverkauf",
    "einkauf-und-wareneingang",
    "lager-und-mindestbestand",
  ],
} satisfies BlogPost;
