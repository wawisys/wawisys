import type { BlogPost } from "../types";

export default {
  slug: "faq-auf-produktseiten",
  title: "FAQ auf Produktseiten: häufige Fragen direkt am Artikel eintragen",
  seoTitle: "FAQ auf Produktseiten im Online-Shop – wawisys",
  description:
    "FAQ auf Produktseiten: häufige Fragen direkt am Artikel eintragen, im Shop zum Aufklappen zeigen und für viele Artikel über die REST-API setzen.",
  date: "2026-12-30",
  kind: "Neu",
  keywords: ["faq auf produktseiten", "häufige Fragen Artikel", "FAQ Online-Shop"],
  answer:
    "Eine FAQ auf Produktseiten pflegst du in wawisys jetzt direkt am Artikel: Artikel öffnen, unter „Häufige Fragen (GEO)“ Fragen mit Antworten eintragen und „Fragen speichern“ tippen. Der Shop zeigt sie sofort unter der Beschreibung zum Aufklappen und meldet sie als FAQ-Daten. Für viele Artikel geht es über die REST-API oder mit Claude.",
  body: `
    Passt das Teil zu meinem Gerät? Was ist im Lieferumfang? Solche Fragen entscheiden, ob jemand kauft oder abspringt. Eine FAQ auf Produktseiten beantwortet sie dort, wo sie entstehen. Bisher lagen die Fragen nur im SEO-Bereich, jetzt stehen sie auch beim Artikel selbst.

    ## Wie trage ich eine FAQ auf Produktseiten ein?

    1. Artikel öffnen und zu „Häufige Fragen (GEO)“ scrollen.
    2. „Frage hinzufügen“ tippen, Frage und Antwort eintragen.
    3. „Fragen speichern“ tippen.

    Es sind dieselben Fragen wie im SEO-Bereich. Du pflegst sie also nur einmal, egal an welcher Stelle. Meldet die Prüfung „Keine häufigen Fragen“, führt der Link jetzt direkt zum Feld am Artikel.

    ## Wie viele Fragen brauche ich je Artikel?

    Drei bis acht sind ein guter Richtwert, möglich sind zehn. Gute Quellen sind E-Mails, Bewertungen und die Kundenfragen im Shop. Mehr dazu steht im Beitrag [FAQ für KI-Suchmaschinen](/blog/faq-fuer-ki-suchmaschinen).

    ## Wie geht das für viele Artikel auf einmal?

    Die REST-API kennt beim Artikel jetzt das Feld „faq“. Es ersetzt die ganze Liste, eine leere Liste entfernt alle Fragen. Mit der [Verbindung zu Claude](/blog/claude-verbinden) geht es auch per Chat.

    ## Was ist bei den Produktbildern neu?

    Der Shop zeigt das Titelbild auf der Produktseite jetzt ganz. Quadratische Fotos und Bilder mit Text am Rand werden nicht mehr beschnitten. Über die REST-API lässt sich ein Bild außerdem ersetzen: Platz und Alt-Text bleiben erhalten.
  `,
  faq: [
    {
      q: "Wo stehen die häufigen Fragen im Shop?",
      a: "Auf der Produktseite unter der Beschreibung und vor den Bewertungen. Jede Frage lässt sich einzeln aufklappen.",
    },
    {
      q: "Muss ich eine FAQ auf Produktseiten bei jedem Artikel anlegen?",
      a: "Nein. Ohne Fragen zeigt der Shop den Abschnitt nicht an. Der SEO-Bereich listet die Artikel ohne Fragen als Hinweis auf.",
    },
  ],
  related: ["faq-fuer-ki-suchmaschinen", "artikel-im-online-shop-anlegen", "claude-verbinden"],
} satisfies BlogPost;
