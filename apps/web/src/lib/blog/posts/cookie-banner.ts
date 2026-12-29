import type { BlogPost } from "../types";

export default {
  slug: "cookie-banner",
  title: "Cookie-Banner im Shop: Tracking erst nach Einwilligung",
  description:
    "Cookie-Banner mit Einwilligung nach DSGVO: Google Analytics, Ads, Meta- und TikTok-Pixel laden erst nach Zustimmung, jede Entscheidung wird protokolliert.",
  date: "2026-12-18",
  kind: "Anleitung",
  keywords: [
    "Cookie-Banner",
    "Einwilligung Tracking",
    "DSGVO Cookie",
    "Meta-Pixel Einwilligung",
    "Consent-Banner",
  ],
  answer:
    "Die App „Cookie-Banner“ in wawisys holt die Einwilligung deiner Besucher ein, bevor Dienste wie Google Analytics, Google Ads, Meta-Pixel oder TikTok-Pixel laden. Du trägst nur die Kennungen ein, passt Texte und Aussehen an und schaltest den Banner ein. Jede Entscheidung wird mit gekürzter IP protokolliert und lässt sich als CSV nachweisen.",
  body: `
    Tracking und Werbe-Pixel brauchen in der EU eine Einwilligung – vorher dürfen sie nicht laden. Ein wawisys-Shop setzt von sich aus keine Tracking-Cookies. Erst wenn du einen Dienst einträgst, braucht es einen Banner.

    ## Wie richte ich den Cookie-Banner ein?

    1. Unter „Apps“ „Cookie-Banner“ öffnen, „Installieren“ und „Erlauben und installieren“ tippen.
    2. Unter „Dienste“ die Kennungen eintragen, z. B. Google-Tag-IDs (G-… und AW-…), Meta-Pixel-ID oder TikTok-Pixel-ID. Für Google Ads gibt es zusätzlich das [Conversion-Tracking beim Kauf](/blog/google-ads-conversion-tracking).
    3. „Texte“ und „Aussehen“ anpassen; die Vorschau zeigt das Ergebnis.
    4. „Banner im Shop zeigen“ anhaken und speichern.
    5. Den Text unter „Für deine Datenschutzerklärung“ in deine Rechtstexte übernehmen.

    ## Wann erscheint der Banner?

    Erst, wenn ein Dienst eingetragen ist. Die Dienste laden erst nach der Einwilligung des Besuchers – vorher geht nichts an Dritte.

    ## Wie weise ich Einwilligungen nach?

    Jede Entscheidung wird mit gekürzter IP protokolliert. „Protokoll als CSV“ lädt den Nachweis. „Erneut fragen“ zeigt allen Besuchern den Banner noch einmal, z. B. nach einer Änderung der Datenschutzerklärung.

    ## Was ist mit eingebetteten Videos?

    Videos von YouTube und Vimeo sowie Karten auf [Inhaltsseiten](/blog/inhaltsseiten-und-weiterleitungen) laden erst nach einem Klick, unabhängig vom Banner.

    ## Welche Apps nutzen den Banner?

    Zum Beispiel „ChatGPT Ads“: Pixel und Server-Events laufen nur mit Einwilligung über den Cookie-Banner. Alle Apps findest du im [App-Katalog](/apps). Für deine Kundenliste gibt es den [Newsletter mit Double-Opt-in](/blog/newsletter-double-opt-in) – auch dort zählt wawisys keine Öffnungen.

    wawisys liefert keine Rechtsberatung. Lass deine Datenschutzerklärung prüfen.
  `,
  faq: [
    {
      q: "Brauche ich in wawisys immer einen Cookie-Banner?",
      a: "Nein. Ein wawisys-Shop setzt von sich aus kein Tracking ein. Der Banner wird nötig, sobald du einen Dienst wie Google Analytics oder ein Werbe-Pixel einträgst.",
    },
    {
      q: "Laden Google Analytics und Meta-Pixel vor der Einwilligung?",
      a: "Nein. Die eingetragenen Dienste laden erst, nachdem der Besucher im Banner zugestimmt hat.",
    },
    {
      q: "Wie weise ich Einwilligungen nach?",
      a: "Jede Entscheidung wird mit gekürzter IP protokolliert; „Protokoll als CSV“ lädt den Nachweis herunter.",
    },
  ],
  related: ["newsletter-double-opt-in", "inhaltsseiten-und-weiterleitungen", "shop-eroeffnen"],
} satisfies BlogPost;
