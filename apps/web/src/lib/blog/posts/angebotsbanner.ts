import type { BlogPost } from "../types";

export default {
  slug: "angebotsbanner-auf-der-startseite",
  title: "Angebotsbanner auf der Startseite – das Wochenangebot im ersten Blick",
  seoTitle: "Angebotsbanner auf der Startseite – wawisys",
  description:
    "Ein Angebotsbanner zeigt das MHD-Wochenangebot statt des normalen Banners, mit Preis von heute und Link zum Artikel – und verschwindet, wenn das Angebot endet.",
  date: "2026-12-28",
  kind: "Neu",
  keywords: [
    "Angebotsbanner",
    "Banner auf der Startseite",
    "Wochenangebot",
    "Bild für Social Media",
  ],
  answer:
    "Ein Angebotsbanner zeigt in wawisys das laufende MHD-Wochenangebot ganz oben auf der Startseite, statt des normalen Banners. Darin stehen Artikel, Preis der Rabattstufe von heute und der Grund für den Rabatt, ein Klick führt zum Artikel mit gewähltem Angebot. Endet das Angebot oder ist die Charge leer, steht wieder das normale Banner da.",
  body: `
    Das [MHD-Wochenangebot](/blog/mhd-wochenangebot) wählt jede Woche eine Charge mit kurzem MHD aus. Damit Kunden das Angebot auch sehen, bekommt jeder Vorschlag jetzt ein Angebotsbanner. Es geht mit dem Angebot live und verschwindet mit ihm, ohne dass du etwas am Shop änderst.

    ## Wo erscheint das Angebotsbanner?

    Solange das Wochenangebot läuft, ersetzt das Angebotsbanner das erste Banner deiner Startseite. Hat die Startseite kein Banner, steht es ganz oben. Alles andere bleibt, wie es ist: Theme, Abschnitte und offene Entwürfe im Shop-Editor fasst der KI Automat nicht an.

    Das Banner ist kein festes Bild, sondern Text auf deinen Shopfarben. Darum stimmt der Preis immer: Springt der Rabatt auf die nächste Stufe, etwa von 20 auf 30 Prozent, zeigt die Startseite beim nächsten Aufruf den neuen Preis. Das ganze Banner ist ein Link zur Artikelseite, auf der das Angebot schon gewählt ist.

    ## Wie sieht das Banner aus?

    Zwei Vorlagen stehen zur Wahl. „Foto rechts“ setzt den Text auf deine Flächenfarbe und das Foto daneben, am Handy darüber. „Foto als Hintergrund“ legt das Foto über die ganze Fläche und den Text auf ein abgedunkeltes Feld, damit er lesbar bleibt. Hochkantfotos werden nie verzerrt.

    Als Foto nimmt wawisys das erste Produktbild. Unter „KI Automat“ → „Banner“ kannst du stattdessen ein eigenes Bild hochladen. Vorlage und Bild ändert der Inhaber, jede Änderung steht im Protokoll des Automaten.

    ## Welche Bilder gibt es für Mail und Social Media?

    Zu jedem Vorschlag rendert wawisys drei Bilder aus derselben Vorlage: 1920 × 800 für die Startseite, 1080 × 1350 hochkant fürs Handy und 1200 × 628 für Mail und Social Media. Jedes gibt es als WebP und als JPG zum Herunterladen. Wechselt die Rabattstufe, entstehen die Bilder neu, spätestens nach einer Stunde.

    Ein Angebotsbanner gibt es nur für das MHD-Wochenangebot, nicht für ein [Angebot je Charge](/blog/mhd-ware-verkaufen), das du von Hand startest. Mit „Alles anhalten“ im KI Automat endet das Angebot, und das Banner ist sofort weg. Wie das Angebot per Mail zu deinen Abonnenten kommt, steht unter [Angebotsmail](/blog/angebotsmail-ueber-eigenen-mailserver).
  `,
  faq: [
    {
      q: "Ändert das Angebotsbanner mein Theme oder meine Startseite?",
      a: "Nein. Das Angebotsbanner steht nur, solange das Wochenangebot läuft, an der Stelle des ersten Banners. Theme, Abschnitte und Entwürfe bleiben unverändert.",
    },
    {
      q: "Stimmt der Preis im Banner, wenn der Rabatt steigt?",
      a: "Ja. Im Shop ist das Banner Text, kein festes Bild, und zeigt immer den Preis der Rabattstufe von heute. Die Bilder für Mail und Social entstehen bei jeder neuen Stufe neu.",
    },
    {
      q: "Kann ich ein eigenes Bild verwenden?",
      a: "Ja. Unter „KI Automat“ → „Banner“ lädt der Inhaber ein eigenes Bild hoch (JPG, PNG, WebP oder AVIF bis 10 MB) oder geht zurück zum Produktfoto.",
    },
  ],
  related: [
    "mhd-wochenangebot",
    "angebotsmail-ueber-eigenen-mailserver",
    "mhd-ware-verkaufen",
    "chargen-und-mhd",
  ],
} satisfies BlogPost;
