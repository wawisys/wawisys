import type { BlogPost } from "../types";

export default {
  slug: "produktvideo-im-online-shop",
  title: "Produktvideo im Online-Shop: YouTube, Vimeo oder eigenes MP4 in der Artikelgalerie",
  seoTitle: "Produktvideo im Online-Shop – Galerie und Abschnitt",
  description:
    "Produktvideo im Online-Shop: In wawisys stehen YouTube, Vimeo oder ein eigenes MP4 frei sortiert zwischen den Artikelbildern. YouTube lädt erst nach dem Tipp.",
  date: "2026-12-31",
  kind: "Neu",
  keywords: [
    "produktvideo im online-shop",
    "YouTube-Video im Shop einbinden",
    "Video in der Produktgalerie",
    "Zwei-Klick-Lösung YouTube",
  ],
  answer:
    "Ein Produktvideo im Online-Shop legst du in wawisys direkt am Artikel an: YouTube- oder Vimeo-Link einfügen oder ein eigenes MP4 hochladen und in der Galerie an die gewünschte Stelle schieben. Das Titelbild bleibt ein Bild. YouTube und Vimeo laden erst, wenn der Kunde auf „Video abspielen“ tippt. Für Startseite und Landingpages gibt es den Abschnitt „Video“.",
  body: `
    Ein kurzes Video zeigt, wie ein Ersatzteil eingebaut wird, wie ein Stoff fällt oder wie groß ein Gerät wirklich ist. Bisher ging das in wawisys nur in Inhaltsseiten und im Blog. Jetzt steht das Produktvideo im Online-Shop dort, wo Kunden es suchen: in der Bildergalerie des Artikels.

    ## Wie kommt ein Produktvideo im Online-Shop in die Artikelgalerie?

    Auf der Artikelseite unter „Bilder“ gibt es zwei neue Wege. „Video verlinken“ nimmt einen Link von YouTube oder Vimeo, auch Kurzlinks wie youtu.be oder Shorts. „Video hochladen“ nimmt ein eigenes MP4 oder WebM bis 50 MB. Bis zu fünf Videos passen an einen Artikel. Bilder und Videos stehen in einer Reihe und lassen sich mit den Pfeilen oder durch Ziehen sortieren. Das Titelbild bleibt immer ein Bild: Rückt ein Video ganz nach vorn, steht das erste Bild davor. So bleiben Kacheln, Warenkorb, Google Shopping und Marktplätze unverändert, denn [Produktfeeds](/blog/google-shopping-feed) bekommen weiter nur die Bilder.

    ## Lädt YouTube schon beim Öffnen der Seite?

    Nein. Bis zum Tipp zeigt der Shop nur ein Vorschaubild. Das holt der Shop-Server einmal bei YouTube oder Vimeo und liefert es danach selbst aus, wie die Artikelbilder. Der Browser des Kunden spricht also nicht mit Google. Erst „Video abspielen“ lädt das Video von youtube-nocookie.com bzw. Vimeo mit „Do Not Track“, und es startet sofort. Darunter steht ein kurzer Hinweis mit Link zum Datenschutz des Anbieters. Ein eigenes MP4 kommt ganz vom eigenen Server.

    ## Wie baue ich ein Video auf der Startseite ein?

    Im [Seiten-Baukasten](/blog/seiten-baukasten) gibt es den Abschnitt „Video“. Er nimmt einen YouTube- oder Vimeo-Link, dazu Überschrift, Text und Knopf. Unter „Aufbau“ wählst du „Video groß, Text darüber“ oder „Video neben dem Text“. Wer ein eigenes Vorschaubild möchte, wählt es unter „Eigenes Vorschaubild“ aus den Medien. Auch hier lädt das Video erst nach dem Tipp.
  `,
  faq: [
    {
      q: "Wie viele Videos kann ein Produktvideo im Online-Shop haben – also wie viele je Artikel?",
      a: "Bis zu fünf Videos je Artikel, dazu wie bisher bis zu 20 Bilder. Eigene Dateien dürfen höchstens 50 MB groß sein, MP4 oder WebM.",
    },
    {
      q: "Brauche ich für YouTube eine Einwilligung im Cookie-Banner?",
      a: "Der Shop lädt nichts von YouTube, bevor der Kunde auf „Video abspielen“ tippt, und der Hinweis davor nennt den Anbieter. Der Tipp gilt nur für dieses eine Video, gespeichert wird nichts. Ob deine Datenschutzerklärung dazu passt, klärst du am besten mit deiner Rechtsberatung.",
    },
    {
      q: "Kommt das Video auch zu Google Shopping oder eBay?",
      a: "Nein. Feeds und Marktplätze bekommen weiter nur die Bilder des Artikels, das Titelbild bleibt immer ein Bild.",
    },
  ],
  related: ["seiten-baukasten", "artikel-im-online-shop-anlegen", "google-shopping-feed"],
} satisfies BlogPost;
