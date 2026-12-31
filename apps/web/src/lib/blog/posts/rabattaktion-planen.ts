import type { BlogPost } from "../types";

export default {
  slug: "rabattaktion-planen",
  title: "Rabattaktion planen: eigener Start, eigenes Ende und ein fertiges Banner im KI Automat",
  seoTitle: "Rabattaktion planen im KI Automat – wawisys",
  description:
    "Rabattaktion planen in wawisys: Start und Ende je Angebot selbst festlegen, ein fertiges Banner hochladen und in drei Spalten sehen, was live und geplant ist.",
  date: "2026-12-31",
  kind: "Neu",
  keywords: [
    "rabattaktion planen",
    "Angebot zeitlich planen",
    "eigenes Banner hochladen",
    "Aktionskalender Online-Shop",
  ],
  answer:
    "Eine Rabattaktion planen geht im KI Automat jetzt je Angebot: Du legst „Live ab“ mit Uhrzeit und „Endet am“ selbst fest, bis zu 6 Wochen im Voraus und bis zu 4 Wochen lang. Statt des erzeugten Banners lädst du ein fertiges hoch oder wählst es aus den Medien. Die Übersicht zeigt in drei Spalten, was live ist, was geplant ist und was zuletzt lief.",
  body: `
    Der KI Automat arbeitet im Wochenplan: Mittwoch vorbereiten, Donnerstag live, eine Woche lang. Das passt meistens. Aber manchmal soll ein Angebot zum Wochenende starten, zum Monatsanfang oder genau dann, wenn ein Newsletter rausgeht. Jetzt kannst du eine Rabattaktion planen, ohne den Wochenplan für alle anderen Angebote zu ändern.

    ## Wie kann ich eine Rabattaktion planen?

    Tippe in der Übersicht des KI Automat das Angebot an. Unter „Termin“ wählst du „Live ab“ mit Datum und voller Stunde und „Endet am“; das Angebot läuft bis 23:59 Uhr an diesem Tag. Das geht, solange es noch nicht live ist, egal ob es auf deine Freigabe wartet oder schon freigegeben ist.

    Ein verschobenes Angebot verfällt nicht mehr am Wochenwechsel, sondern erst nach seinem eigenen Ende. Die Angebotsmail geht im selben Abstand zum Start raus wie im Wochenplan, ohne Änderung zwei Stunden danach. Beim [MHD-Wochenangebot](/blog/mhd-wochenangebot) reicht das Ende höchstens bis zum letzten Verkaufstag der Charge, damit nichts nach dem MHD im Angebot steht. Der nächste Wochenlauf nimmt keine Charge und keinen Artikel, die schon in einem geplanten Angebot stecken.

    ## Kann ich ein eigenes Banner hochladen?

    Ja. Unter „KI Automat“ → „Banner“ lädst du beim Angebot ein fertiges Banner hoch, zum Beispiel aus Canva, oder wählst eines aus den Medien. Dazu kommt ein Alternativtext, der sagt, was auf dem Bild steht. Die Startseite zeigt das Banner dann so, wie es ist, verlinkt auf das Angebot. Für Mail und Social setzt wawisys es ohne Beschnitt in die drei Formate. Das geht schon, bevor das Angebot live ist. Am schnellsten führt der Link „Banner hochladen“ in der Kachel des Angebots dorthin.

    Ein fertiges Banner rechnet nicht mit: Preis und Rabatt im Bild hältst du selbst aktuell. Wer das nicht möchte, bleibt beim [Angebotsbanner](/blog/angebotsbanner-auf-der-startseite), das den Preis der Rabattstufe von heute zeigt.

    ## Warum hilft die neue Übersicht beim Rabattaktion planen?

    Die Übersicht zeigt drei Spalten: „Jetzt live“, „Geplant“ und „Zuletzt“, jeweils mit Artikelbild, Preis und Termin. Unter „Geplant“ steht auch, wann der nächste Wochenlauf vorschlägt und welche [Ladenhüter](/blog/ladenhueter-verkaufen) als Nächstes drankommen. Was auf deine Freigabe wartet, steht oben.
  `,
  faq: [
    {
      q: "Wie weit im Voraus kann ich eine Rabattaktion planen?",
      a: "Bis zu 6 Wochen im Voraus, und ein Angebot läuft höchstens 4 Wochen. Ohne eigenen Termin gilt der Wochenplan aus den Einstellungen.",
    },
    {
      q: "Wird mein hochgeladenes Banner beschnitten?",
      a: "Nein. Im Shop erscheint es so, wie es ist. Für Mail und Social setzt wawisys es unbeschnitten in die Formate, den Rand füllt die Shopfarbe.",
    },
    {
      q: "Kann ich den Termin ändern, wenn das Angebot schon läuft?",
      a: "Nein, nur vorher. Ein laufendes MHD-Angebot beendest du im Lager bei der Charge mit „Angebot beenden“, alle Angebote des Automaten mit „Alles anhalten“.",
    },
  ],
  related: [
    "sonderangebot-anlegen",
    "angebotsbanner-auf-der-startseite",
    "mhd-wochenangebot",
    "ladenhueter-verkaufen",
  ],
} satisfies BlogPost;
