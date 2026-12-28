/*
 * Ein Blogbeitrag auf wawisys.com/blog – eine Datei je Beitrag unter lib/blog/posts/, eingetragen in
 * lib/blog/index.ts. Die Regeln für Suchmaschinen (SEO) und KI-Antworten (GEO) prüft blog.test.ts:
 * Fokus-Stichwort in Titel und Kurzantwort, Meta-Beschreibung 120–160 Zeichen, Kurzantwort zuerst,
 * Fragen als Zwischenüberschriften, FAQ, mindestens zwei interne Links im Text und zwei verwandte
 * Beiträge. Nur belegte Aussagen – keine erfundenen Zahlen, Kunden oder Bewertungen.
 */

import type { WawisysVideo } from "@wawisys/ui/videos";

export interface BlogFaq {
  /** Frage, wie man sie in eine Suche oder einen Chat tippt – endet mit „?“ */
  q: string;
  /** Vollständige Antwort in ein bis drei Sätzen, ohne Verweis auf den übrigen Text */
  a: string;
}

export interface BlogPost {
  /** Adresse unter /blog/…: Kleinbuchstaben, Ziffern, Bindestriche – mit dem Fokus-Stichwort */
  slug: string;
  /** Überschrift (H1) */
  title: string;
  /** Titel für Suchmaschinen, wenn die Überschrift zu lang ist (höchstens 60 Zeichen) */
  seoTitle?: string;
  /** Meta-Beschreibung, 120–160 Zeichen */
  description: string;
  /** Tag der Veröffentlichung (JJJJ-MM-TT) – bei Funktionen der Release-Tag */
  date: string;
  /** Tag der letzten inhaltlichen Änderung (JJJJ-MM-TT) */
  updated?: string;
  /** Rubrik */
  kind: "Neu" | "Anleitung" | "Neuigkeiten";
  /** Stichwörter, das erste ist das Fokus-Stichwort */
  keywords: string[];
  /** „Kurz gesagt“: die direkte Antwort in 30–90 Wörtern – steht oben und wird gern zitiert */
  answer: string;
  /** Text im kleinen Markdown aus lib/blog/markdown.ts; Zwischenüberschriften gern als Fragen */
  body: string;
  /** Häufige Fragen – sichtbar am Ende und als FAQPage für Suchmaschinen */
  faq: BlogFaq[];
  /** Verwandte Beiträge (Slugs) für „Weiterlesen“ */
  related: string[];
  /** Video zum Beitrag (YouTube), steht unter „Kurz gesagt“ und als VideoObject im JSON-LD */
  video?: WawisysVideo;
}
