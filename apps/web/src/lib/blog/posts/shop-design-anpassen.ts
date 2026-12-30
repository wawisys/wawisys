import { VIDEO_SHOP_DESIGN } from "@wawisys/ui/videos";
import type { BlogPost } from "../types";

export default {
  slug: "shop-design-anpassen",
  title: "Shop-Design anpassen ohne Code: Farben, Schrift und Banner (Video)",
  seoTitle: "Shop-Design anpassen ohne Code – Video – wawisys",
  description:
    "Shop-Design anpassen in unter einer Minute: Hauptfarbe, Schrift, Ecken und Banner ändern, als Entwurf prüfen und veröffentlichen – als Video und Anleitung.",
  date: "2026-12-30",
  kind: "Anleitung",
  keywords: ["shop-design anpassen", "Online-Shop gestalten", "Shop-Farben ändern", "Shop-Editor"],
  answer:
    "Dein Shop-Design anpassen kannst du in wawisys unter Einstellungen → „Shop gestalten“: Hauptfarbe, Schrift und Ecken wählen und „Als Entwurf speichern“. Den Banner füllst du mit Text und Bild, Abschnitte fügst du per Klick hinzu, prüfst alles in der Vorschau für Rechner und Handy und veröffentlichst es. Erst dann sehen Besucher das neue Design.",
  body: `
    Wie du dein Shop-Design anpassen kannst, ohne eine Zeile Code zu schreiben, zeigt das Video in unter einer Minute: von der Hauptfarbe bis zum veröffentlichten Banner. Darunter stehen die Schritte zum Nachlesen.

    ## Wie kann ich mein Shop-Design anpassen?

    1. Unter Einstellungen → „Shop gestalten“ bei „Farben“ die Hauptfarbe für Knöpfe, Preise und Links wählen.
    2. Unter „Schrift und Form“ Schrift und Ecken einstellen und „Als Entwurf speichern“ tippen.
    3. Den Banner mit Text und Bild füllen.
    4. In der Vorschau zwischen Rechner und Handy wechseln und bei Bedarf einen neuen Abschnitt hinzufügen; mit den Pfeilen sortierst du die Abschnitte.
    5. „Veröffentlichen“ tippen – jetzt sehen Besucher das neue Design.

    ## Sehen Kunden meine Änderungen sofort?

    Nein. Jede Änderung landet zuerst im Entwurf, der Shop zeigt bis zum Veröffentlichen das bisherige Design. So kannst du in Ruhe ausprobieren. Wie Startseite und Landingpages aus Abschnitten entstehen, erklärt [Seiten-Baukasten](/blog/seiten-baukasten); Bilder für Banner und Abschnitte verwaltest du in der [Medienverwaltung](/blog/medienverwaltung).

    ## Was ist in welchem Tarif enthalten?

    Hauptfarbe, Schrift, Ecken und den Shop-Editor gibt es in jedem Tarif. Mehr Gestaltung, zum Beispiel eine eigene Schrift, gibt es ab dem Tarif Shop. Wer gerade erst startet, findet die Pflichtpunkte vor dem Start unter [Online-Shop eröffnen](/blog/shop-eroeffnen).
  `,
  faq: [
    {
      q: "Brauche ich Programmierkenntnisse, um mein Shop-Design anpassen zu können?",
      a: "Nein. Farben, Schrift, Ecken, Banner und Abschnitte stellst du per Auswahl und Klick ein; Code ist nicht nötig.",
    },
    {
      q: "Kann ich beim Shop-Design anpassen sehen, wie der Shop auf dem Handy aussieht?",
      a: "Ja. Die Vorschau im Shop-Editor zeigt deinen Shop für Rechner und Handy, bevor du veröffentlichst.",
    },
  ],
  related: ["seiten-baukasten", "medienverwaltung", "shop-eroeffnen"],
  video: VIDEO_SHOP_DESIGN,
} satisfies BlogPost;
