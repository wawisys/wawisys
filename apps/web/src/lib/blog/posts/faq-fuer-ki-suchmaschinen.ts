import type { BlogPost } from "../types";

export default {
  slug: "faq-fuer-ki-suchmaschinen",
  title: "FAQ für KI-Suchmaschinen: häufige Fragen je Artikel und Seite eintragen",
  seoTitle: "FAQ für KI-Suchmaschinen im Online-Shop – wawisys",
  description:
    "FAQ für KI-Suchmaschinen: je Artikel und Seite häufige Fragen eintragen – sichtbar im Shop, als FAQ-Daten für Google und ChatGPT, dazu llms.txt.",
  date: "2026-12-29",
  kind: "Neu",
  keywords: ["faq für ki-suchmaschinen", "GEO Online-Shop", "llms.txt Shop", "FAQPage"],
  answer:
    "Eine FAQ für KI-Suchmaschinen trägst du in wawisys im SEO-Bereich bei jeder Seite ein: unter „Häufige Fragen (GEO)“ bis zu zehn Fragen mit kurzer Antwort. Der Shop zeigt sie aufklappbar unter dem Inhalt und meldet sie als FAQ-Daten (FAQPage). Dazu erstellt er /llms.txt selbst, und ein Schalter sperrt oder erlaubt KI-Crawler im robots.txt.",
  body: `
    Kunden fragen heute nicht nur Google, sondern auch ChatGPT, Perplexity oder Googles KI-Übersicht. Diese Systeme zitieren gern kurze, klare Antworten auf echte Fragen. Optimieren für solche Antworten heißt GEO (Generative Engine Optimization). Eine FAQ für KI-Suchmaschinen ist der einfachste Anfang – und sie hilft auch Kunden, die direkt im Shop nach der Antwort suchen.

    ## Wo trage ich die FAQ für KI-Suchmaschinen ein?

    1. „SEO“ öffnen und bei einer Seite – Startseite, Kategorie, Artikel, Inhaltsseite, Landingpage oder Blogbeitrag – „Titel und Beschreibung“ tippen.
    2. Unter „Häufige Fragen (GEO)“ auf „Frage hinzufügen“ tippen, Frage und Antwort eintragen.
    3. „Speichern“ tippen. Der Shop zeigt die Fragen sofort unter dem Inhalt.

    Titel, Beschreibung und [Hauptkeyword](/blog/hauptkeyword-festlegen) stehen auf derselben Seite – so pflegst du alles, was Google und KI-Suche lesen, an einer Stelle. Bei Artikeln geht es auch ohne Umweg: Die [FAQ auf Produktseiten](/blog/faq-auf-produktseiten) trägst du direkt beim Artikel ein.

    ## Was prüft der SEO-Bereich bei den Fragen?

    - keine Fragen auf der Seite oder weniger als drei: Hinweis
    - Antwort unter 60 Zeichen: Warnung, denn so beantwortet sie die Frage meist nicht vollständig
    - Antwort über 800 Zeichen: Hinweis – KI-Systeme zitieren eher kurze Antworten
    - Frage ohne Fragezeichen: Hinweis, weil Kunden in Fragen suchen

    ## Was macht der Shop automatisch für KI-Suchmaschinen?

    Jede Frage steht sichtbar auf der Seite und zugleich als strukturierte FAQ-Daten im Quelltext – nur sichtbare Fragen, so wie Google es verlangt. Unter /llms.txt liegt eine kurze Übersicht deines Shops für KI-Systeme: Beschreibung, die Fragen der Startseite und die wichtigsten Kategorien, Artikel, Seiten und Beiträge mit je einem Satz. Unten im SEO-Bereich sperrst oder erlaubst du unter „KI-Suchmaschinen (GEO)“ die Crawler von OpenAI, Anthropic, Perplexity und anderen im robots.txt. Google und Bing bleiben davon unberührt.

    ## Kann Claude die Fragen für mich eintragen?

    Ja. Mit der [Verbindung zu Claude](/blog/claude-verbinden) und einem Schlüssel mit dem Recht „shop:design“ liest Claude alle Seiten samt Befunden und trägt Titel, Beschreibung, Hauptkeyword und Fragen ein – zum Beispiel „Schreib für alle Artikel ohne FAQ drei häufige Fragen aus den Artikelbeschreibungen“. Lass dir die Fragen vorher zeigen: Sie wirken sofort im Shop.
  `,
  faq: [
    {
      q: "Woher bekomme ich gute Fragen für die FAQ für KI-Suchmaschinen?",
      a: "Aus dem Alltag: Fragen aus E-Mails, aus den Fragen zum Artikel und aus Bewertungen, dazu „Ähnliche Fragen“ bei Google. Antworte nur mit Angaben, die stimmen.",
    },
    {
      q: "Werde ich schlechter bei Google gefunden, wenn ich KI-Crawler sperre?",
      a: "Nein. Der Schalter sperrt nur die Crawler der KI-Anbieter, darunter Google-Extended für Gemini. Googlebot und Bingbot für die normale Suche bleiben frei.",
    },
    {
      q: "Wie viele Fragen sind sinnvoll?",
      a: "Drei bis acht je Seite, höchstens zehn. Lieber wenige echte Kaufzweifel gut beantworten als viele allgemeine Fragen.",
    },
  ],
  related: [
    "faq-auf-produktseiten",
    "hauptkeyword-festlegen",
    "seo-im-online-shop",
    "claude-verbinden",
  ],
} satisfies BlogPost;
