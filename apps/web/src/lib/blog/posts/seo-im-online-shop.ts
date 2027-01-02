import { VIDEO_SEO } from "@wawisys/ui/videos";
import type { BlogPost } from "../types";

export default {
  slug: "seo-im-online-shop",
  title: "SEO im Online-Shop: Titel, Meta-Beschreibung und Prüfung an einem Ort",
  seoTitle: "SEO im Online-Shop: Titel und Prüfung – wawisys",
  description:
    "SEO im Online-Shop: eigener Titel und Meta-Beschreibung mit Google-Vorschau für jede Seite, dazu eine Prüfung aller Shop-Seiten mit Link zum Beheben.",
  date: "2026-12-29",
  updated: "2027-01-02",
  kind: "Neu",
  keywords: [
    "seo im online-shop",
    "Meta-Beschreibung Shop",
    "SEO-Titel Produktseite",
    "Onpage-SEO Prüfung",
  ],
  answer:
    "SEO im Online-Shop steuerst du in wawisys unter „SEO“: Dort prüft der Shop alle Seiten auf fehlende, zu lange oder doppelte Titel und Meta-Beschreibungen, wenig Text, fehlende Alt-Texte und ungünstige Adressen. Jeder Befund führt zur passenden Stelle; Titel und Beschreibung trägst du mit Google-Vorschau und Längenanzeige direkt ein.",
  body: `
    Titel und Meta-Beschreibung entscheiden mit, ob jemand in Google auf deinen Shop klickt. Bisher hat wawisys beides automatisch gebildet. Mit dem neuen Bereich für SEO im Online-Shop legst du es für jede Seite selbst fest und siehst auf einen Blick, wo es hakt. Das Video zeigt die Schritte in unter einer Minute, vom ersten Befund bis zur Search Console.

    ## Was prüft der Bereich SEO im Online-Shop?

    Geprüft werden die Startseite, alle Kategorien, aktiven Artikel, Seiten und Beiträge – so, wie der Shop sie gerade zeigt. Entwürfe und inaktive Artikel zählen nicht.

    - Titel: fehlt, zu lang (Google schneidet ab ca. 580 Pixel ab), zu kurz (unter 20 Zeichen), doppelt
    - Meta-Beschreibung: fehlt, nur von der Startseite geerbt, zu lang (ab ca. 1000 Pixel), zu kurz (unter 70 Zeichen), doppelt
    - Überschrift über 70 Zeichen, wenig Text (Artikel unter 100, Seiten unter 250 Wörtern)
    - Bilder ohne Alt-Text, Adressen über 115 Zeichen oder mit Großbuchstaben und Unterstrich

    Fehler stehen vor Warnungen, Warnungen vor Hinweisen. Bei jeder Seite führt ein Link zum Beheben: Titel und Beschreibung gleich im SEO-Bereich, Text und Bilder beim Artikel oder bei der Seite.

    ## Wie lege ich Titel und Meta-Beschreibung fest?

    1. „SEO“ öffnen und bei einer Seite „Titel und Beschreibung“ tippen.
    2. „SEO-Titel“ und „Meta-Beschreibung“ eintragen. Die Vorschau zeigt das Suchergebnis, der Balken die Länge – grün passt, gelb ist zu kurz, rot schneidet Google ab.
    3. „Speichern“ tippen. Der Shop zeigt es sofort.

    Bleibt ein Feld leer, gilt wie bisher: Titel „Name · Shop“, Beschreibung aus dem Anfang der Artikelbeschreibung oder dem Auszug der Seite. Ein eigener Titel steht ohne Shopnamen – den schreibst du bei Bedarf selbst dazu.

    ## Wie verbinde ich den Shop mit der Google Search Console?

    1. In der Search Console eine Property mit „URL-Präfix“ anlegen und „HTML-Tag“ wählen.
    2. In wawisys unter „SEO“ ganz unten bei „Bestätigungs-Tags“ den Code eintragen oder den ganzen Meta-Tag einfügen.
    3. „Speichern“ tippen und in der Search Console auf „Bestätigen“ klicken.

    Danach siehst du bei Google, mit welchen Suchbegriffen dein Shop gefunden wird. Einen bestimmten Platz in der Suche garantiert das nicht.

    ## Was macht der Shop ohnehin richtig?

    Kanonische Adressen, Sitemap und robots.txt, strukturierte Daten für Artikel mit Preis und Verfügbarkeit sowie Brotkrumen setzt wawisys auf jeder Seite selbst. Die [Marke in den Produktdaten](/blog/marke-in-den-produktdaten) trägst du je Artikel ein. Seiten nur für Mitglieder und Entwürfe bleiben aus Google heraus. Wie du den ganzen Shop vor dem Start sperrst, steht unter [Shop auf noindex setzen](/blog/shop-auf-noindex-setzen); wie du eine Artikeladresse änderst, ohne Rankings zu verlieren, unter [Produkt-URL ändern](/blog/produkt-url-aendern).
  `,
  faq: [
    {
      q: "Wie lang darf die Meta-Beschreibung bei SEO im Online-Shop sein?",
      a: "Google zeigt etwa 1000 Pixel, das sind meist 150 bis 160 Zeichen. Der Balken im SEO-Bereich misst die ungefähre Breite und wird rot, wenn Google abschneiden würde.",
    },
    {
      q: "Muss ich für jeden Artikel einen eigenen Titel schreiben?",
      a: "Nein. Ohne eigene Angabe nimmt der Shop „Artikelname · Shopname“. Eigene Titel lohnen sich vor allem für Seiten, die du in Google nach vorne bringen willst.",
    },
  ],
  related: [
    "kategoriebeschreibung-im-online-shop",
    "shop-auf-noindex-setzen",
    "produkt-url-aendern",
    "suche-im-online-shop",
    "hauptkeyword-festlegen",
  ],
  video: VIDEO_SEO,
} satisfies BlogPost;
