import type { BlogPost } from "../types";

export default {
  slug: "ladenhueter-verkaufen",
  title: "Ladenhüter verkaufen: Der KI Automat findet sie selbst und bewirbt sie jede Woche",
  seoTitle: "Ladenhüter verkaufen mit dem KI Automat – wawisys",
  description:
    "Ladenhüter verkaufen ohne Suchen: Der KI Automat findet Artikel ohne Verkauf oder mit zu viel Bestand und bewirbt jede Woche einen als Restposten.",
  date: "2026-12-31",
  kind: "Neu",
  keywords: ["ladenhüter verkaufen", "Überbestand abbauen", "Restposten automatisch", "Lagerhüter"],
  answer:
    "Ladenhüter verkaufen übernimmt in wawisys der KI Automat: Er findet Artikel, die seit 90 Tagen nicht verkauft wurden oder deren Bestand für mehr als 6 Monate reicht, und bewirbt jede Woche einen davon als Restposten – neben dem MHD-Angebot, mit dauerhaft gesenktem Preis, Banner auf der Startseite und Angebotsmail. Die Grenzen stellst du selbst ein.",
  body: `
    Bisher musstest du jeden [Restposten](/blog/restposten-verkaufen) selbst anhaken. Wer viele Artikel führt, weiß aber oft nicht, was seit Monaten im Regal liegt. Jetzt sucht der KI Automat mit: Ladenhüter verkaufen läuft nebenbei, und auch Shops ohne Lebensmittel bekommen jede Woche ein Angebot.

    ## Wie findet der KI Automat Ladenhüter?

    Als Ladenhüter gilt ein Artikel, der seit **90 Tagen nicht verkauft** wurde oder dessen Bestand beim Abverkauf der letzten 90 Tage **für mehr als 6 Monate reicht**. Abo-Lieferungen zählen als Abverkauf. Neue Artikel, die noch keine 90 Tage im Lager liegen, sind nie Ladenhüter. Wie beim Restposten zählen nur aktive Artikel mit Bild und Bestand.

    Von mehreren kommt der mit dem meisten gebundenen Geld zuerst: Bestand mal Einkaufspreis vom Hauptlieferanten, ohne Einkaufspreis mal Verkaufspreis. Artikel mit dem Haken „Restbestand für KI Automat“ haben Vorrang.

    ## Wie kann ich Ladenhüter verkaufen, ohne etwas einzurichten?

    Gar nicht viel tun: Unter „KI Automat“ → „Restposten“ steht, was als Nächstes drankommt, jeweils mit Grund, etwa „seit 143 Tagen kein Verkauf“. Im Wochenlauf schlägt der Automat den obersten Artikel vor; je nach Modus gibst du ihn frei. Zur Live-Zeit sinkt der Preis dauerhaft, gerechnet vom niedrigsten Preis der letzten 30 Tage, und der Shop nennt diesen Preis dazu.

    ## Was ändert sich am MHD-Angebot?

    Nichts, es kommt nur etwas dazu. Das [MHD-Wochenangebot](/blog/mhd-wochenangebot) läuft weiter, der Restposten daneben. Die Startseite zeigt beide Banner untereinander, und die Angebotsmail nennt beide – Abonnenten bekommen weiterhin höchstens eine Angebotsmail je Woche.

    ## Was, wenn ein Artikel nie im Angebot landen soll?

    Saisonware oder Ersatzteile, die bewusst lange liegen, nimmst du mit „Nie als Restposten“ heraus – beim Artikel oder direkt im Reiter „Restposten“. Unter „Einstellungen“ → „Restposten“ änderst du die Grenzen (30 bis 365 Tage, 1 bis 24 Monate) und den Rabatt für gefundene Ladenhüter, Vorgabe 30 %. Oder du schaltest „Ladenhüter selbst finden“ ab; dann zählen nur Artikel mit Haken.
  `,
  faq: [
    {
      q: "Ab wann gilt ein Artikel für das Ladenhüter verkaufen als Ladenhüter?",
      a: "Vorgabe: 90 Tage ohne Verkauf oder Bestand für mehr als 6 Monate. Beides stellst du unter KI Automat → Einstellungen → Restposten selbst ein.",
    },
    {
      q: "Bekommen meine Kunden jetzt zwei Angebotsmails je Woche?",
      a: "Nein. MHD-Angebot und Restposten stehen in derselben Mail; je Woche geht höchstens eine Angebotsmail an jede Adresse.",
    },
    {
      q: "Senkt der Automat den Preis ohne meine Zustimmung?",
      a: "Nur im Modus „Vollautomatisch“. Mit „Mit Freigabe“ siehst du jeden Vorschlag vorher, mit „Nur Vorschau“ ändert sich gar nichts.",
    },
  ],
  related: [
    "restposten-verkaufen",
    "mhd-wochenangebot",
    "automatisches-wochenangebot",
    "rabattaktion-planen",
  ],
} satisfies BlogPost;
