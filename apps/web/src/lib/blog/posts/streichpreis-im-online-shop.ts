import type { BlogPost } from "../types";

export default {
  slug: "streichpreis-im-online-shop",
  title:
    "Streichpreis im Online-Shop: befristeter Rabatt für jeden Artikel, danach wieder der alte Preis",
  seoTitle: "Streichpreis im Online-Shop richtig zeigen – wawisys",
  description:
    "Streichpreis im Online-Shop nach PAngV: befristeter Rabatt für jeden Artikel mit Start und Ende, Tiefstpreis der 30 Tage, Banner, Mail, danach der alte Preis.",
  date: "2027-01-01",
  kind: "Neu",
  keywords: [
    "streichpreis",
    "befristeter Rabatt",
    "niedrigster Preis der letzten 30 Tage",
    "Preisangabenverordnung § 11",
  ],
  answer:
    "Einen Streichpreis im Online-Shop zeigt wawisys jetzt bei jedem befristeten Rabatt richtig: Du legst für einen Artikel Rabatt, Start und Ende fest. Der Shop streicht den niedrigsten Preis der letzten 30 Tage durch, zeigt „−20 %“ und „Angebot bis …“ und rechnet im Warenkorb mit dem Rabattpreis. Um Mitternacht nach dem letzten Tag gilt von selbst wieder der normale Preis.",
  body: `
    Ein Rabatt für ein Wochenende oder eine Aktionswoche war bisher Handarbeit: Preis senken, an das Zurückstellen denken, den Hinweis zum Tiefstpreis selbst formulieren. Mit dem befristeten Rabatt erledigt wawisys das für jeden Artikel, auch ohne MHD und ohne Restbestand.

    ## Wie lege ich einen befristeten Rabatt an?

    Öffne den Artikel und tippe unter „Befristeter Rabatt“ auf „Befristeten Rabatt anlegen“. Du landest unter „Rabatte“ → „Rabattaktionen“, der Artikel ist schon gewählt. Trag den Rabatt (5 bis 90 %), „Live ab“ mit Uhrzeit und „Endet am“ ein und tippe „Rabatt anlegen“. Der Rabatt ist gleich freigegeben, geht zur Startzeit live und läuft auch, wenn der KI Automat ausgeschaltet ist. Danach öffnet sich die Seite der Aktion – dort lädst du bei Bedarf ein fertiges Banner hoch, sonst zeigt die Startseite das [Angebotsbanner](/blog/angebotsbanner-auf-der-startseite) aus der Vorlage. Wie Termine im KI Automat funktionieren, steht in [Rabattaktion planen](/blog/rabattaktion-planen). Für eine Kategorie, eine Marke oder eine Auswahl geht es auch gesammelt: [Rabatt auf mehrere Artikel](/blog/rabatt-auf-mehrere-artikel).

    ## Welcher Streichpreis ist erlaubt?

    Wer mit einer Preissenkung wirbt, muss den niedrigsten Preis der letzten 30 Tage nennen, und der Rabatt rechnet sich von diesem Preis (Preisangabenverordnung § 11). Genau so rechnet wawisys: Der Rabatt gilt vom Tiefstpreis der 30 Tage vor dem Start. Als Streichpreis steht dieser Tiefstpreis durchgestrichen neben dem Rabattpreis, darunter „Angebot: 20 % günstiger als der niedrigste Preis der letzten 30 Tage (…)“ und das Enddatum. Frühere Rabatte zählen dabei mit: Ein zweiter Rabatt kurz nach dem ersten rechnet sich vom damaligen Rabattpreis. Die Kachel in Kategorie und Suche zeigt „−20 %“ und den durchgestrichenen Tiefstpreis.

    ## Was passiert mit dem normalen Preis?

    Er bleibt stehen. In der Zeit des Rabatts rechnen Artikelseite, Warenkorb und Kasse mit dem Rabattpreis für alle Varianten. Danach gilt ohne Zutun wieder der normale Preis – es gibt nichts zurückzustellen. Der Rabatt gilt nur im eigenen Shop: eBay, Amazon und OTTO behalten den normalen Preis. Der [Google-Shopping-Feed](/blog/google-shopping-feed) bekommt den Rabattpreis mit Zeitraum, damit Feed und Shop zusammenpassen.

    ## Wie werben Banner und Mail für den Rabatt?

    Wie bei den anderen Angeboten im KI Automat: Die Startseite zeigt das Banner mit Rabattpreis, Tiefstpreis und Enddatum, wawisys prüft nach dem Start die Shopseite wie ein Kunde, und – wenn eingestellt – geht die [Angebotsmail](/blog/angebotsmail-ueber-eigenen-mailserver) über deinen eigenen Mailserver raus. Scheitert die Prüfung dreimal, endet der Rabatt sofort, und es geht keine Mail raus. Willst du früher aufhören, tippst du dort auf „Rabatt jetzt beenden“.
  `,
  faq: [
    {
      q: "Welchen Streichpreis zeigt der Shop beim befristeten Rabatt?",
      a: "Den niedrigsten Preis der letzten 30 Tage vor dem Start, auch wenn der normale Preis gerade höher ist. Von diesem Preis rechnet sich der Rabatt.",
    },
    {
      q: "Muss ich den Preis nach dem Rabatt zurückstellen?",
      a: "Nein. Der normale Preis bleibt die ganze Zeit stehen. Um Mitternacht nach dem letzten Tag rechnet der Shop von selbst wieder mit ihm.",
    },
    {
      q: "Gilt der Rabatt auch auf eBay, Amazon und OTTO?",
      a: "Auf Wunsch ja. Unter Einstellungen → Marktplätze schaltest du es je Marktplatz ein, sonst bleibt dort der normale Preis. Google Shopping bekommt den Rabattpreis mit Zeitraum.",
    },
    {
      q: "Bekommen Mitglieder oder B2B-Kunden zusätzlich ihren Rabatt?",
      a: "Nein, diese Preise werden nicht addiert. Beim Einmalkauf gilt der niedrigste – Rabattpreis, Gruppen-, Mitglieder- oder Staffelpreis.",
    },
  ],
  related: [
    "rabatt-auf-mehrere-artikel",
    "sonderangebot-anlegen",
    "rabattaktion-planen",
    "restposten-verkaufen",
  ],
} satisfies BlogPost;
