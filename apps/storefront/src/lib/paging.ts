/* Blättern in Artikellisten: Seite in der Adresse als ?seite=2 (Seite 1 ohne Angabe). */

/** Durch 2, 3 und 4 teilbar – die letzte Reihe ist bei jeder Spaltenzahl voll */
export const PAGE_SIZE = 48;

type Params = Record<string, string | string[] | undefined>;

export function pageNumber(value: unknown): number {
  const n = typeof value === "string" && /^\d{1,5}$/.test(value) ? Number(value) : 1;
  return Math.max(n, 1);
}

export function pageCount(total: number, size = PAGE_SIZE): number {
  return Math.max(Math.ceil(total / size), 1);
}

/** Seite hinter dem Ende → letzte Seite */
export function clampPage(page: number, total: number, size = PAGE_SIZE): number {
  return Math.min(page, pageCount(total, size));
}

/** Adresse einer Seite; Suche, Filter und Sortierung bleiben */
export function pageHref(path: string, params: Params, page: number): string {
  const next = new URLSearchParams();
  for (const key of ["q", "sort", "opt", "verfuegbar", "max", "modell", "teil"])
    for (const value of [params[key] ?? []].flat()) next.append(key, value);
  if (page > 1) next.set("seite", String(page));
  return next.size ? `${path}?${next}` : path;
}

export function pageTitle(title: string, page: number): string {
  return page > 1 ? `${title} – Seite ${page}` : title;
}

/** Gezeigte Seitenzahlen: erste, letzte und die Nachbarn; null = Lücke */
export function pageList(page: number, pages: number): (number | null)[] {
  const shown = [...new Set([1, page - 1, page, page + 1, pages])]
    .filter((n) => n >= 1 && n <= pages)
    .sort((a, b) => a - b);
  return shown.flatMap((n, i) => {
    const gap = n - (shown[i - 1] ?? 0);
    // Eine einzelne fehlende Seite zeigen statt „…“
    return gap === 2 ? [n - 1, n] : gap > 2 ? [null, n] : [n];
  });
}
