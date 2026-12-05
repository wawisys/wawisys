/*
 * Seiten und Beiträge aus WordPress (Phase U, U3b) über die öffentliche REST-API
 * (/wp-json/wp/v2/pages, /posts) – ohne Zugang, nur was ohnehin öffentlich ist. Liefert HTML;
 * die Übersetzung macht content-html.ts.
 */

type Fetch = typeof fetch;

export interface WordPressEntry {
  id: number;
  kind: "page" | "post";
  slug: string;
  /** Alte Adresse (Pfad) – für Weiterleitung und Abgleich */
  path: string;
  title: string;
  html: string;
  excerpt: string;
  date: Date | null;
}

export class WordPressError extends Error {}

const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#8230;|&hellip;/g, "…")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Ist unter der Adresse eine WordPress-REST-API erreichbar? */
export async function isWordPress(base: string, fetchImpl: Fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchImpl(
      `${base.replace(/\/$/, "")}/wp-json/wp/v2/pages?per_page=1&_fields=id`,
      {
        headers: { Accept: "application/json" },
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!res.ok) return false;
    return Array.isArray(await res.json().catch(() => null));
  } catch {
    return false;
  }
}

/** Alle veröffentlichten Seiten bzw. Beiträge, seitenweise (je 50), höchstens `max` */
export async function* wordpressContent(
  base: string,
  kind: "page" | "post",
  fetchImpl: Fetch = fetch,
  max = 500,
): AsyncGenerator<WordPressEntry[]> {
  const root = base.replace(/\/$/, "");
  let seen = 0;
  for (let page = 1; seen < max; page++) {
    const res = await fetchImpl(
      `${root}/wp-json/wp/v2/${kind === "page" ? "pages" : "posts"}?per_page=50&page=${page}&status=publish&_fields=id,slug,link,title,content,excerpt,date`,
      {
        headers: { Accept: "application/json" },
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      },
    );
    // WordPress antwortet hinter der letzten Seite mit 400 (rest_post_invalid_page_number)
    if (res.status === 400 && page > 1) return;
    if (!res.ok) throw new WordPressError(`WordPress antwortet mit ${res.status}.`);
    const rows = (await res.json()) as {
      id: number;
      slug: string;
      link: string;
      title: { rendered: string };
      content: { rendered: string };
      excerpt?: { rendered: string };
      date?: string;
    }[];
    if (rows.length === 0) return;
    seen += rows.length;
    yield rows.map((r) => {
      let path = `/${r.slug}`;
      try {
        path = new URL(r.link).pathname;
      } catch {
        /* Adresse aus dem Slug */
      }
      const date = r.date ? new Date(r.date) : null;
      return {
        id: r.id,
        kind,
        slug: r.slug,
        path,
        title: strip(r.title.rendered),
        html: r.content.rendered,
        excerpt: strip(r.excerpt?.rendered ?? "").slice(0, 300),
        date: date && !Number.isNaN(date.getTime()) ? date : null,
      };
    });
    if (rows.length < 50) return;
  }
}
