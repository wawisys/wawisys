import type { BlogPost } from "../types";

export default {
  slug: "saisonale-nachfrage",
  title: "Saisonale Nachfrage im Bestellvorschlag: das Vorjahr rechnet mit",
  seoTitle: "Saisonale Nachfrage im Bestellvorschlag – wawisys",
  description:
    "Saisonale Nachfrage in wawisys: Der Bestellvorschlag gewichtet den Abverkauf mit dem Vorjahr – vor Weihnachten mehr, im Sommerloch weniger nachbestellen.",
  date: "2026-12-27",
  kind: "Neu",
  keywords: ["saisonale Nachfrage", "Saisonfaktor", "Bestellvorschlag", "Disposition"],
  answer:
    "Saisonale Nachfrage berücksichtigt der Bestellvorschlag in wawisys über einen Saisonfaktor: Er vergleicht, wie viel vor einem Jahr im kommenden Zeitraum verkauft wurde, mit den 90 Tagen davor, und multipliziert den aktuellen Abverkauf damit. Das gilt ab 10 Verkäufen im Vergleichszeitraum und höchstens bis zum 0,5- bis 3-Fachen. Der Schalter steht im Bestellvorschlag und ist von Anfang an an.",
  body: `
    Der [Bestellvorschlag aus Abverkauf und Abo](/blog/bestellvorschlag-aus-abverkauf) rechnet mit dem, was in den letzten 90 Tagen verkauft wurde. Das passt, solange die Nachfrage gleich bleibt. Vor Weihnachten, zum Grillsommer oder zum Schulanfang ändert sie sich aber jedes Jahr ähnlich – und genau dann ist der Artikel leer, bevor die Nachbestellung da ist. Deshalb zählt jetzt das Vorjahr mit: Der Bestellvorschlag erkennt die saisonale Nachfrage deiner Artikel aus dem Lagerjournal.

    ## Wie berücksichtigt wawisys saisonale Nachfrage?

    Für jeden Artikel, der seit mehr als einem Jahr und 90 Tagen im Lager gebucht ist, schaut wawisys zwei Zeiträume vor einem Jahr an:

    - **die 90 Tage davor** – dieselbe Zeitspanne, mit der der Bestellvorschlag heute rechnet, nur ein Jahr früher;
    - **den kommenden Zeitraum** – Lieferzeit des Lieferanten plus Reichweite, ein Jahr früher.

    Lief der Artikel im kommenden Zeitraum doppelt so gut wie in den 90 Tagen davor, ist der Saisonfaktor 2. Der heutige Abverkauf zählt dann doppelt. Weil der Faktor mit deinem aktuellen Abverkauf multipliziert wird, zählt Wachstum mit: Verkaufst du dieses Jahr insgesamt mehr, schlägt wawisys auch zur Saison mehr vor. Abo-Lieferungen und Stornos behandelt wawisys wie im übrigen Bestellvorschlag.

    ## Ein Beispiel für den Saisonfaktor

    Ein Espresso verkauft sich gerade einmal alle zwei Tage. Vor einem Jahr gingen in den 90 Tagen vor heute 30 Packungen weg, in den 42 Tagen danach 21 – also anderthalbmal so viel am Tag. Der Saisonfaktor ist 1,5, der Bestellvorschlag rechnet mit 0,75 Packungen am Tag statt 0,5. Mit Lieferzeit 14 Tage, Reichweite 4 Wochen und einem Abo mit 2 Packungen steigt der Bedarf von 23 auf 34. In der Zeile steht dann „Saison ×1,5“.

    ## Wann gilt der Saisonfaktor nicht?

    Damit ein paar zufällige Verkäufe den Vorschlag nicht verdrehen, braucht es mindestens 10 Verkäufe in den 90 Tagen des Vorjahres. Der Faktor liegt zwischen 0,5 und 3 und wird auf eine Nachkommastelle gerundet. Artikel ohne ein volles Vorjahr rechnen wie bisher. Ein reiner Saisonartikel, der in den letzten 90 Tagen gar nicht verkauft wurde, bekommt keinen Vorschlag aus dem Faktor – dafür hilft weiter ein [Mindestbestand](/blog/lager-und-mindestbestand) oder „Auffüllen bis“.

    Den Schalter „Saison aus dem Vorjahr berücksichtigen“ findest du unter „Einkauf“ → „Bestellvorschlag“, neben der Reichweite. Er gilt für deine ganze Firma.
  `,
  faq: [
    {
      q: "Muss ich für die saisonale Nachfrage etwas einstellen?",
      a: "Nein. Der Saisonfaktor ist von Anfang an eingeschaltet und greift von selbst, sobald ein Artikel ein volles Vorjahr mit genug Verkäufen hat.",
    },
    {
      q: "Woran sehe ich, ob der Saisonfaktor gerechnet hat?",
      a: "In der Zeile des Artikels im Bestellvorschlag steht dann zum Beispiel „Saison ×1,8“ neben Abverkauf, Abos und Lieferzeit.",
    },
    {
      q: "Zählen auch Verkäufe aus der alten Warenwirtschaft?",
      a: "Nur, wenn sie als Lagerbuchungen in wawisys stehen. Der Saisonfaktor rechnet mit dem Lagerjournal, nicht mit importierten Bestellungen allein.",
    },
  ],
  related: [
    "bestellvorschlag-aus-abverkauf",
    "einkauf-und-wareneingang",
    "lager-und-mindestbestand",
  ],
} satisfies BlogPost;
