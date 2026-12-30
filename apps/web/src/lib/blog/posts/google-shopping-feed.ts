import type { BlogPost } from "../types";

export default {
  slug: "google-shopping-feed",
  title: "Google-Shopping-Feed: Artikel ohne Export ins Merchant Center bringen",
  seoTitle: "Google-Shopping-Feed für den Online-Shop – wawisys",
  description:
    "Google-Shopping-Feed mit der App „Google Shopping“: Feed-URL ins Merchant Center, je Variante ein Eintrag, auch für Facebook, Instagram und Pinterest.",
  date: "2026-12-30",
  kind: "Neu",
  keywords: [
    "google-shopping-feed",
    "google merchant center feed",
    "produktfeed facebook katalog",
    "xml produktfeed shop",
  ],
  answer:
    "Einen Google-Shopping-Feed bekommst du in wawisys mit der App „Google Shopping“: installieren, die Feed-URL kopieren und im Google Merchant Center als Produktquelle mit täglichem Abruf eintragen. Der Feed entsteht bei jedem Abruf aus deinen Artikeln – mit Preis, Bestand, Bildern, EAN, Marke und Grundpreis, je Variante ein Eintrag.",
  body: `
    Wer seine Artikel in Google Shopping zeigen will, braucht einen Produktfeed im Google Merchant Center. Oft heißt das: CSV exportieren, hochladen, und nach jeder Preisänderung von vorn. Mit dem Google-Shopping-Feed von wawisys entfällt das – Google holt sich die Daten selbst.

    ## Wie richte ich den Google-Shopping-Feed ein?

    1. Unter „Apps“ die App „Google Shopping“ installieren und „Öffnen“ tippen.
    2. Die „Feed-URL“ kopieren. Sie endet auf /google-shopping.xml.
    3. Im Merchant Center unter Produkte → Datenquellen eine Produktquelle hinzufügen, „Datei hinzufügen“ wählen, die URL eintragen und den täglichen Abruf einstellen.
    4. Unter Einstellungen → Versand und Rückgabe die Versandkosten eintragen – dieselben wie in wawisys unter Einstellungen → Versand.

    Die Adresse antwortet, sobald dein Shop eröffnet ist.

    ## Was steht im Feed?

    - je Variante ein Eintrag mit gemeinsamer Gruppe und eigenem Link – die Produktseite wählt die Variante vor, damit Preis und Bestand zu Google passen
    - Farbe, Größe, Material und Muster aus den Optionen des Artikels
    - die EAN als GTIN; ohne EAN meldet der Feed den Artikel als „ohne Kennzeichnung“
    - die [Marke aus dem Artikel](/blog/marke-in-den-produktdaten), den Grundpreis und das Versandgewicht, wenn eingetragen
    - die Kategorie als Produkttyp

    Artikel nur für Mitglieder, nur im Abo und Abo-Boxen bleiben draußen. Auf der Seite der App siehst du, welche Artikel fehlen, warum, und wie viele keine Marke oder EAN haben.

    ## Kann ich denselben Feed für Facebook und Instagram nutzen?

    Ja. Meta liest das Format von Google: Im Commerce Manager unter Katalog → Datenquellen dieselbe Adresse eintragen. Pinterest und Microsoft Merchant Center nehmen sie ebenfalls. Sterne in Google Shopping kommen über den eigenen Feed für [Bewertungen in Google Shopping](/blog/bewertungen-in-google-shopping).
  `,
  faq: [
    {
      q: "Muss ich den Google-Shopping-Feed nach Preisänderungen neu hochladen?",
      a: "Nein. Google ruft die Adresse nach Plan ab, meist täglich, und bekommt jedes Mal die aktuellen Preise, Bestände und neuen Artikel.",
    },
    {
      q: "Warum stehen keine Versandkosten im Feed?",
      a: "Versandkosten mit Gratis-Grenze lassen sich im Merchant Center genauer einstellen als je Artikel. Du trägst sie dort einmal ein – wie unter Einstellungen → Versand.",
    },
    {
      q: "Was passiert mit Artikeln ohne Bild?",
      a: "Google verlangt ein Bild. Artikel ohne Bild oder mit Preis 0 € lässt der Feed aus und nennt sie auf der Seite der App unter „Übersprungen“.",
    },
  ],
  related: [
    "bewertungen-in-google-shopping",
    "marke-in-den-produktdaten",
    "google-tag-manager-einbinden",
  ],
} satisfies BlogPost;
