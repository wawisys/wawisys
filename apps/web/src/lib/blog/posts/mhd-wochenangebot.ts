import type { BlogPost } from "../types";

export default {
  slug: "mhd-wochenangebot",
  title: "MHD-Wochenangebot – der KI Automat wählt die Charge der Woche",
  seoTitle: "MHD-Wochenangebot mit dem KI Automat – wawisys",
  description:
    "Das MHD-Wochenangebot wählt jede Woche eine Charge mit kurzem MHD, rechnet Rabatt und Text vor und geht erst nach deiner Freigabe live.",
  date: "2026-12-27",
  kind: "Neu",
  keywords: ["MHD-Wochenangebot", "KI Automat", "Angebot der Woche", "Ware mit kurzem MHD"],
  answer:
    "Das MHD-Wochenangebot ist der erste Ablauf im KI Automat von wawisys: Jede Woche prüft er deine Chargen mit MHD, wählt nach festen Regeln die eine aus, die sonst am ehesten liegen bleibt, und schlägt Rabatt und Text vor. Je nach Modus wartet er auf deine Freigabe oder startet das Angebot selbst. Jeder Schritt steht im Protokoll, und ein Tipp hält alles an.",
  body: `
    Mit dem [Angebot je Charge](/blog/mhd-ware-verkaufen) bringst du Ware mit kurzem MHD von Hand ins Angebot. Das MHD-Wochenangebot nimmt dir die Auswahl ab: Einmal in der Woche sucht der KI Automat die passende Charge und bereitet das Angebot vor. Du findest ihn im Menü unter „KI Automat“, am Handy unter „Einstellungen“.

    ## Wie wählt das MHD-Wochenangebot die Charge aus?

    Die Auswahl rechnet wawisys mit festen Regeln, nicht mit KI. Geprüft werden freie Chargen mit MHD und Bestand in einem Shop-Lager. Für jede Charge schätzt der Automat aus den Verkäufen der letzten 28 Tage, wie viel bis zum letzten Verkaufstag übrig bleibt. Gewählt wird die Charge mit dem höchsten Restwert, also übrige Stück mal Preis.

    Außen vor bleiben Artikel ohne Bild, Chargen unter der Mindestmenge, Chargen, deren MHD zu nah oder noch zu weit weg ist, und Ware, die sich voraussichtlich auch ohne Angebot verkauft. Im Vorschlag siehst du alle geprüften Chargen mit dem Grund, warum sie nicht gewählt wurden.

    ## Was passiert, wenn ich den Vorschlag freigebe?

    Der Rabatt folgt denselben Stufen wie beim Angebot je Charge, Vorgabe 20, 30 und 50 Prozent. Im Vorschlag steht der Preis, etwa „799,20 € statt 999,00 €“, dazu Betreff, Bannertitel und Text mit dem Grund. Gibst du ihn frei, startet das Angebot zur geplanten Zeit, Vorgabe Donnerstag 8 Uhr. Ohne deine Antwort geht nichts live, und eine Freigabe aus der Vorwoche verfällt.

    Drei Modi stehen zur Wahl: „Nur Vorschau“ bereitet vor, ohne je live zu gehen. „Mit Freigabe“ ist die Vorgabe. „Vollautomatisch“ startet nach Zeitplan. Einschalten, Modus und Zeiten ändert nur der Inhaber. Freigeben und anhalten dürfen auch Admins.

    ## Welche Rolle spielt die KI beim KI Automat?

    Die KI schreibt nur Texte, sie entscheidet nichts. Bevor ein KI-Text in den Vorschlag kommt, prüft wawisys ihn: keine Zahlen außer den Platzhaltern für Preis, Prozent und MHD, keine Links und keine Gesundheitsversprechen. Fällt ein Text durch oder ist keine KI verfügbar, nimmt der Automat einen festen Standardtext. KI-Texte kommen mit dem Zusatzpaket „+ KI“, das noch nicht buchbar ist. Bis dahin schreibt der Automat mit dem Standardtext.

    Mit „Alles anhalten“ stoppst du offene Läufe sofort, ein laufendes Wochenangebot endet. Im Protokoll steht jeder Schritt mit Uhrzeit und Namen, vom Testlauf über die Freigabe bis zum Ende des Angebots. Auf der Startseite zeigt ein [Angebotsbanner](/blog/angebotsbanner-auf-der-startseite) das laufende Wochenangebot. Wie Chargen und MHD zusammenspielen, steht unter [Chargen und MHD](/blog/chargen-und-mhd).
  `,
  faq: [
    {
      q: "Geht das MHD-Wochenangebot ohne meine Zustimmung live?",
      a: "Nur im Modus „Vollautomatisch“. Vorgabe beim MHD-Wochenangebot ist „Mit Freigabe“: Ohne deinen Tipp auf „Freigeben“ startet kein Angebot.",
    },
    {
      q: "Kann ich den KI Automat vorher ausprobieren?",
      a: "Ja. „Testlauf jetzt“ bereitet den Vorschlag dieser Woche sofort vor. Im Modus „Nur Vorschau“ geht nie etwas live.",
    },
    {
      q: "Wie viele Angebote startet der Automat?",
      a: "Höchstens einen neuen Lauf je Woche. Das Angebot läuft bis zum Ende seiner Charge, wie beim Angebot je Charge.",
    },
  ],
  related: [
    "mhd-ware-verkaufen",
    "angebotsbanner-auf-der-startseite",
    "chargen-und-mhd",
    "claude-verbinden",
  ],
} satisfies BlogPost;
