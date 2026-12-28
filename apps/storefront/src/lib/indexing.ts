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
}

export function shopRobots(state: IndexingState): { index: false; follow: false } | undefined {
  return state.live && state.searchIndexing && !state.preview
    ? undefined
    : { index: false, follow: false };
}

export function robotsTxt(state: IndexingState, origin: string): string {
  if (!state.live) return "User-agent: *\nDisallow: /\n";
  if (!state.searchIndexing) return "User-agent: *\nAllow: /\n";
  return `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
}
