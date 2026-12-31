import type { BlogPost } from "../types";

export default {
  slug: "restposten-verkaufen",
  title: "Restposten verkaufen: Der KI Automat senkt den Preis und bewirbt den Restbestand",
  seoTitle: "Restposten verkaufen mit dem KI Automat – wawisys",
  description:
    "Restposten verkaufen: Haken am Artikel setzen, Rabatt eintragen – der KI Automat senkt den Preis rechtssicher und zeigt ihn eine Woche in Banner und Mail.",
  date: "2026-12-30",
  kind: "Neu",
  keywords: ["restposten verkaufen", "Restbestand abverkaufen", "Preissenkung 30 Tage"],
  answer:
    "Restposten verkaufen geht in wawisys mit einem Haken: Am Artikel „Restbestand für KI Automat“ setzen und den Rabatt eintragen, Vorschlag 30 %. Jede Woche senkt der KI Automat neben dem MHD-Angebot den Preis eines Restpostens dauerhaft, gerechnet vom niedrigsten Preis der letzten 30 Tage, und bewirbt den Artikel eine Woche mit Banner auf der Startseite und Angebotsmail.",
  body: `
    Bisher hat der KI Automat nur Ware mit nahem MHD angeboten ([MHD-Wochenangebot](/blog/mhd-wochenangebot)). Restbestände ohne Haltbarkeitsdatum blieben liegen: die letzten Stück einer Farbe, ein Auslaufmodell, Ersatzteile für ein altes Gerät. Jetzt kannst du auch Restposten verkaufen, ohne selbst Banner und Mail zu bauen.

    ## Wie kann ich Restposten verkaufen?

    1. Den Artikel öffnen und unten bei „KI Automat“ den Haken „Restbestand für KI Automat“ setzen.
    2. Den Rabatt in Prozent eintragen, vorgeschlagen sind 30 %, und speichern.
    3. Fertig. Je nach Modus siehst du den Vorschlag unter „KI Automat“ und gibst ihn frei.

    ## Wann ist der Restbestand dran?

    Jede Woche, neben dem MHD-Angebot: Der Automat nimmt einen Restbestand – aktiv, mit Bild und Bestand, Preis noch nicht gesenkt. Artikel mit Haken kommen zuerst; ohne Haken findet er [Ladenhüter](/blog/ladenhueter-verkaufen) auch selbst. Zur Live-Zeit sinkt der Preis aller Varianten, Banner und Mail laufen eine Woche. Danach endet der Lauf, der neue Preis bleibt – je Artikel senkt der Automat nur einmal.

    ## Warum rechnet der Rabatt vom Tiefstpreis der letzten 30 Tage?

    Wer mit einer Preissenkung wirbt, muss den niedrigsten Preis der letzten 30 Tage nennen; die Ausnahme für Ware mit ablaufender Haltbarkeit gilt für Restposten nicht. Darum rechnet wawisys den Rabatt von diesem Preis und schreibt ihn dazu, etwa „Restposten: 30 % günstiger als der niedrigste Preis der letzten 30 Tage (9,00 €)“ – auf der Artikelseite, im Banner und in der Mail. Den Preisverlauf führt der Shop selbst.

    Geht nach dem Livegang etwas schief – die Prüfung der Shopseite findet Preis oder Hinweis dreimal nicht –, nimmt der Automat die Senkung zurück. Die [Preisvorschläge](/blog/preisvorschlaege-mit-mindestmarge) lassen Artikel mit Haken aus, damit kein Vorschlag den Restposten wieder teurer macht.
  `,
  faq: [
    {
      q: "Kann ich Restposten verkaufen, wenn der Artikel ein MHD hat?",
      a: "Ja. Ist der Artikel in derselben Woche schon das MHD-Angebot, nimmt der Automat als Restposten einen anderen Artikel; der Haken wirkt dann in einer späteren Woche.",
    },
    {
      q: "Wird der Preis nach der Woche wieder erhöht?",
      a: "Nein. Die Senkung ist dauerhaft, nur Banner und Angebotsmail enden nach einer Woche. Den Preis kannst du jederzeit selbst ändern.",
    },
  ],
  related: [
    "ladenhueter-verkaufen",
    "mhd-wochenangebot",
    "automatisches-wochenangebot",
    "preisvorschlaege-mit-mindestmarge",
  ],
} satisfies BlogPost;
