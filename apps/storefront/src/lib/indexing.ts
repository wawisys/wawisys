/**
 * Suchmaschinen je Shop. Drei Fälle:
 * - Entwurf oder Vorschau: noindex, robots.txt sperrt alles.
 * - Geöffnet, Aufnahme ausgeschaltet: noindex auf jeder Seite, robots.txt lässt das Lesen zu – nur
 *   so sehen Suchmaschinen das noindex. Eine Sperre könnte Adressen trotzdem in den Index bringen.
 * - Geöffnet: alles frei, mit Sitemap.
 */
export interface IndexingState {
  live: boolean;
  /** Einstellungen → Shop eröffnen → „In Suchmaschinen aufnehmen“ */
  searchIndexing: boolean;
  /** Entwurfs- oder Inhalts-Vorschau */
  preview?: boolean;
  /** SEO-Bereich → KI-Suchmaschinen; false = KI-Crawler im robots.txt gesperrt */
  aiCrawlers?: boolean;
}

/**
 * Crawler der KI-Anbieter (Training und KI-Suche). Googlebot und Bingbot bleiben frei –
 * Google-Extended steuert nur Gemini und die KI-Funktionen, nicht die normale Suche.
 */
export const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "meta-externalagent",
  "Bytespider",
] as const;

export function shopRobots(state: IndexingState): { index: false; follow: false } | undefined {
  return state.live && state.searchIndexing && !state.preview
    ? undefined
    : { index: false, follow: false };
}

export function robotsTxt(state: IndexingState, origin: string): string {
  if (!state.live) return "User-agent: *\nDisallow: /\n";
  const blocked =
    state.aiCrawlers === false
      ? AI_CRAWLERS.map((bot) => `User-agent: ${bot}\nDisallow: /\n`).join("\n") + "\n"
      : "";
  if (!state.searchIndexing) return `${blocked}User-agent: *\nAllow: /\n`;
  return `${blocked}User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
}
