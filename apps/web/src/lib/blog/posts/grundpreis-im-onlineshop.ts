import type { BlogPost } from "../types";

export default {
  slug: "grundpreis-im-onlineshop",
  title: "Grundpreis im Onlineshop – automatisch je kg, Liter oder Meter",
  seoTitle: "Grundpreis im Onlineshop automatisch – wawisys",
  description:
    "Grundpreis im Onlineshop: Inhalt je Variante eintragen, wawisys nennt den Preis je kg, l oder m an Artikel, Kachel und Warenkorb, dazu MHD oder Verbrauchsdatum.",
  date: "2026-12-27",
  kind: "Neu",
  keywords: [
    "Grundpreis im Onlineshop",
    "Grundpreis angeben",
    "Preis je kg Onlineshop",
    "Verbrauchsdatum Onlineshop",
  ],
  answer:
    "Den Grundpreis im Onlineshop rechnet wawisys jetzt selbst: Du trägst je Variante den Inhalt ein, etwa 200 g oder 0,75 l, und der Shop zeigt den Preis je Kilogramm, Liter, Meter oder Quadratmeter an der Artikelseite, in der Kachel und im Warenkorb. Ändert sich der Preis, stimmt der Grundpreis sofort mit. Dazu kommt die Wahl zwischen MHD und Verbrauchsdatum.",
  body: `
    Wer Lebensmittel, Kosmetik oder Meterware verkauft, muss neben dem Preis den Grundpreis nennen, also den Preis je Kilogramm, Liter oder Meter. Bisher hast du ihn in wawisys von Hand in die Beschreibung geschrieben. Jetzt steht der Grundpreis im Onlineshop automatisch neben dem Preis.

    ## Wie trage ich den Grundpreis im Onlineshop ein?

    1. Den Artikel öffnen.
    2. Bei jeder Variante unter „Inhalt“ die Füllmenge eintragen, zum Beispiel „200 g“, „0,75 l“, „1 kg“ oder „2 m“.
    3. Schon beim Tippen steht darunter der Grundpreis, etwa „Grundpreis 14,95 € / 1 kg“.
    4. „Speichern“ tippen.

    wawisys versteht Gramm, Kilogramm, Milliliter, Liter, Meter und Quadratmeter. Gramm und Milliliter rechnet es auf 1 kg und 1 l um. Jede Variante hat ihren eigenen Inhalt, die Kekse in 200 g und 500 g bekommen also jeweils den richtigen Grundpreis.

    ## Wo sieht der Kunde den Grundpreis?

    Auf der Artikelseite steht unter dem Preis der Inhalt mit Grundpreis, etwa „200 g · 14,95 € / 1 kg“. Die Kachel in Kategorie und Startseite zeigt den Grundpreis zum günstigsten Preis, der Warenkorb den Grundpreis je Position. Kunden einer B2B-Gruppe mit Nettopreisen sehen auch den Grundpreis netto.

    Viele Artikel auf einmal: Beim [Artikel-Import](/blog/chargen-importieren) gibt es die Spalte „Inhalt“, und über [Claude](/blog/claude-verbinden) oder die API setzt du den Inhalt per Artikelnummer.

    ## MHD oder Verbrauchsdatum?

    Im Lagerjournal wählst du jetzt die Art des Datums, wie sie auf der Packung steht: Mindesthaltbarkeitsdatum oder Verbrauchsdatum. Der Shop schreibt dann „Mindestens haltbar bis“ oder „Zu verbrauchen bis“, die Packliste „MHD“ oder „verbr. bis“. Mehr zu [Chargen und MHD](/blog/chargen-und-mhd).

    Neu ist auch die Reihenfolge beim Verkauf mit mehreren Lagern. Bisher nahm wawisys erst das Standard-Lager und darin die früheste Charge. Jetzt geht die Charge mit dem frühesten Datum zuerst raus, egal in welchem Shop-Lager sie liegt.

    Außerdem merkt sich wawisys ab jetzt jede Preisänderung mit Datum. Das ist die Grundlage, um bei einer Preisaktion den niedrigsten Preis der letzten 30 Tage zu nennen.
  `,
  faq: [
    {
      q: "Muss ich den Grundpreis im Onlineshop selbst ausrechnen?",
      a: "Nein. Du trägst nur den Inhalt der Variante ein, den Grundpreis im Onlineshop rechnet wawisys aus dem aktuellen Preis.",
    },
    {
      q: "Welche Einheiten kann ich als Inhalt eintragen?",
      a: "Gramm, Kilogramm, Milliliter, Liter, Meter und Quadratmeter, zum Beispiel 250 g, 0,75 l oder 2 m.",
    },
    {
      q: "Was ändert sich bei Ware mit Verbrauchsdatum?",
      a: "Der Shop schreibt „Zu verbrauchen bis“ statt „Mindestens haltbar bis“, die Packliste „verbr. bis“; nach dem Datum verkauft der Shop die Charge nicht mehr.",
    },
  ],
  related: ["chargen-und-mhd", "chargen-importieren", "rueckruf-einer-charge"],
} satisfies BlogPost;
