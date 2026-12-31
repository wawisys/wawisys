import type { BlogPost } from "../types";

export default {
  slug: "sonderangebot-anlegen",
  title: "Sonderangebot anlegen: eigene Charge oder Restposten im KI Automat, auch wenn er aus ist",
  seoTitle: "Sonderangebot anlegen im KI Automat – wawisys",
  description:
    "Sonderangebot anlegen in wawisys: MHD-Charge oder Restposten wählen, Rabatt, Start und Ende eintragen, Banner hochladen – auch bei ausgeschaltetem KI Automat.",
  date: "2026-12-31",
  kind: "Neu",
  keywords: [
    "sonderangebot anlegen",
    "Angebot selbst anlegen",
    "MHD-Ware rabattieren",
    "Restposten reduzieren",
  ],
  answer:
    "Ein Sonderangebot anlegen geht im KI Automat jetzt auch ohne seinen Vorschlag: In der Übersicht auf „Angebot selbst anlegen“ tippen, eine MHD-Charge oder einen Restposten wählen, Rabatt in Prozent, Start mit Uhrzeit und Ende eintragen. Das Angebot ist gleich freigegeben, geht zur Startzeit live und läuft auch, wenn der Automat ausgeschaltet ist. Danach lädst du direkt ein fertiges Banner hoch.",
  body: `
    Der KI Automat sucht jede Woche selbst eine Charge und einen Restposten aus. Findet er keine passende Charge oder ist er ausgeschaltet, stand die Übersicht bisher leer da. Jetzt kannst du ein Sonderangebot anlegen, wann du willst, mit deinem Rabatt und deinem Termin.

    ## Wie kann ich ein Sonderangebot anlegen?

    Öffne „KI Automat“ → „Übersicht“ und tippe oben auf „Angebot selbst anlegen“. Für ein [MHD-Angebot](/blog/mhd-wochenangebot) wählst du die Charge aus der Liste, sortiert nach MHD, mit Bestand und Preis. Für einen Restposten suchst du den Artikel über Titel, SKU oder EAN. Dann trägst du den Rabatt (5 bis 90 %), „Live ab“ mit Uhrzeit und „Endet am“ ein und tippst „Angebot anlegen“.

    Danach öffnet sich der Reiter „Banner“ genau beim neuen Angebot. Dort lädst du ein fertiges Banner hoch, etwa aus Canva, oder wählst eines aus den Medien. Lässt du das aus, zeigt die Startseite das [Angebotsbanner](/blog/angebotsbanner-auf-der-startseite) aus der Vorlage.

    ## Was passiert mit dem Preis?

    Bei einer MHD-Charge wird nur diese Charge günstiger, mit festem Rabatt bis zum Ende, ohne Rabattstufen. Das Ende reicht höchstens bis zum letzten Verkaufstag vor dem MHD. Beim Restposten sinkt der Preis aller Varianten zum Start dauerhaft, gerechnet vom niedrigsten Preis der letzten 30 Tage, wie bei [Ladenhütern](/blog/ladenhueter-verkaufen). Eine Charge oder ein Artikel, der schon in einem offenen Angebot steckt, geht nicht doppelt, und der Wochenlauf lässt ihn ebenfalls aus.

    ## Warum ist die Übersicht jetzt aufgeräumter?

    Oben steht in einer Zeile, was gerade los ist, zum Beispiel „Diese Woche kein Angebot – keine passende Charge gefunden“ oder „Ein Angebot wartet auf deine Freigabe“. Darunter steht genau ein passender Knopf: freigeben, fortsetzen oder ein Angebot selbst anlegen. „Alles anhalten“ erscheint nur, wenn wirklich ein Angebot live oder geplant ist. Wochenplan und Testlauf klappen unter „So arbeitet der Automat“ ein. Wie du Termine verschiebst, steht im Beitrag [Rabattaktion planen](/blog/rabattaktion-planen).
  `,
  faq: [
    {
      q: "Kann ich ein Sonderangebot anlegen, wenn der KI Automat aus ist?",
      a: "Ja. Ein selbst angelegtes Angebot ist gleich freigegeben und geht zur Startzeit live, auch bei ausgeschaltetem Automaten. Nur wenn er angehalten ist, geht es nicht – dann erst „Fortsetzen“.",
    },
    {
      q: "Schreibt die KI die Texte für mein eigenes Angebot?",
      a: "Nein, ein selbst angelegtes Angebot bekommt die Standardtexte. Preis, Charge und Termin bestimmst du.",
    },
    {
      q: "Kann ich jeden beliebigen Artikel befristet reduzieren?",
      a: "Ja, seit dem 1. Januar 2027: mit dem befristeten Rabatt, danach gilt wieder der alte Preis. Wie der Shop dabei den Streichpreis zeigt, steht in [Streichpreis im Online-Shop](/blog/streichpreis-im-online-shop).",
    },
  ],
  related: [
    "streichpreis-im-online-shop",
    "rabattaktion-planen",
    "mhd-wochenangebot",
    "ladenhueter-verkaufen",
  ],
} satisfies BlogPost;
