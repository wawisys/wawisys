import { VIDEO_PRODUCT_CREATE } from "@wawisys/ui/videos";
import type { BlogPost } from "../types";

export default {
  slug: "artikel-im-online-shop-anlegen",
  title: "Artikel im Online-Shop anlegen: Varianten, Bilder und Bestand (Video)",
  seoTitle: "Artikel im Online-Shop anlegen – Video – wawisys",
  description:
    "Artikel im Online-Shop anlegen in gut einer Minute: Titel, Varianten mit SKU und Preis, Bilder je Farbe und Bestand per Wareneingang – als Video und Anleitung.",
  date: "2026-12-29",
  kind: "Anleitung",
  keywords: [
    "artikel im online-shop anlegen",
    "Produkt mit Varianten anlegen",
    "Varianten Online-Shop",
    "Bestand einbuchen",
  ],
  answer:
    "Einen Artikel im Online-Shop anlegen geht in wawisys unter „Artikel“ → „Neuer Artikel“: Titel, Beschreibung und Kategorie eintragen, unter „Optionen“ Varianten wie Farbe oder Größe anlegen und je Variante SKU und Preis setzen. Nach dem Speichern Bilder hochladen, den Bestand als Wareneingang einbuchen – dann steht der Artikel im Shop.",
  body: `
    Wie du einen Artikel im Online-Shop anlegen kannst, zeigt das Video in gut einer Minute: vom leeren Formular bis zum fertigen Artikel im Shop. Darunter stehen die Schritte zum Nachlesen.

    ## Wie kann ich einen Artikel im Online-Shop anlegen?

    1. Unter „Artikel“ auf „Neuer Artikel“ tippen.
    2. „Titel“, „Beschreibung“ und „Kategorie“ ausfüllen. „Aktiv“ bestimmt, ob der Artikel im Shop erscheint.
    3. Für Varianten unter „Optionen“ „Option hinzufügen“ tippen, zum Beispiel Name „Farbe“ und die Werte.
    4. Je Variante „SKU“, „Preis brutto €“ und „USt.“ eintragen. „SKU-Basis“ mit „Leere füllen“ und „Preis für alle“ mit „Übernehmen“ füllen alle auf einmal.
    5. „Speichern“ tippen und mit „Bilder hinzufügen“ Fotos hochladen – das erste Bild ist das Titelbild.

    ## Wie kommt der Bestand dazu?

    Der Bestand entsteht im Lager, nicht im Artikel-Formular: Buche die gelieferte Menge als Wareneingang ein, dann zeigt der Shop den Artikel als lieferbar. So steht jede Bewegung im Lagerjournal. Wie Mindestbestand und Nachbestellung dazu passen, erklärt [Lager und Mindestbestand](/blog/lager-und-mindestbestand); Lieferungen von Lieferanten laufen über [Einkauf und Wareneingang](/blog/einkauf-und-wareneingang).

    ## Was muss ich bei Varianten beachten?

    Ein Artikel hat höchstens 3 Optionen und 100 Varianten, dazu bis zu 20 Bilder. Jede SKU gibt es nur einmal. Die „Adresse im Shop“ entsteht aus dem Titel; änderst du sie später, leitet die alte automatisch auf die neue weiter. Viele Artikel auf einmal übernimmst du schneller per Datei-Import.
  `,
  faq: [
    {
      q: "Wie lange dauert es, einen Artikel im Online-Shop anzulegen?",
      a: "Mit Varianten, Bildern und Bestand etwa eine Minute, wie im Video. Für viele Artikel ist der Import aus einer CSV- oder Excel-Datei schneller.",
    },
    {
      q: "Kann ich beim Artikel im Online-Shop anlegen Bilder einer Farbe zuordnen?",
      a: "Ja. Nach dem Hochladen ordnest du jedes Bild einer Variante zu; im Shop wechselt das Bild dann mit der gewählten Farbe.",
    },
  ],
  related: ["lager-und-mindestbestand", "einkauf-und-wareneingang", "set-mit-varianten"],
  video: VIDEO_PRODUCT_CREATE,
} satisfies BlogPost;
