/*
 * Textformat der Inhaltsseiten und Blogbeiträge (Phase U, U3) – bewusst klein und ohne HTML,
 * damit nichts Fremdes in den Shop kommt (ENTSCHEIDUNGEN 37/47):
 *
 *   # Überschrift          ## Zwischenüberschrift
 *   - Punkt                1. Schritt
 *   **fett**               [Linktext](https://… | mailto:… | /eigener-pfad)
 *   ![Bildbeschreibung](/media/…)          – nur Bilder aus dem eigenen Speicher
 *   @youtube(VIDEO-ID)  @vimeo(VIDEO-ID)  @maps(Adresse oder Ort)  – mit Zwei-Klick-Lösung
 *
 * Absätze trennt eine Leerzeile. Alles andere ist Text. Reine Funktionen; der Shop rendert die
 * Blöcke als React-Elemente, der Umzug (U3b) erzeugt dieses Format aus HTML.
 */

export type Inline =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "link"; text: string; href: string };

export type EmbedKind = "youtube" | "vimeo" | "maps";

export type ContentBlock =
  | { type: "h2" | "h3"; text: string }
  | { type: "p"; lines: Inline[][] }
  | { type: "ul" | "ol"; items: Inline[][] }
  | { type: "img"; src: string; alt: string }
  | { type: "embed"; kind: EmbedKind; id: string };

/**
 * Erste Pfadteile, die der Shop selbst belegt (Routen unter apps/storefront/src/app/site/[key],
 * Rechtsseiten, Dateien). Eine Seite mit so einem Namen bleibt unter /seite/<slug>; ein Test im
 * Shop prüft, dass jede Route hier steht.
 */
export const RESERVED_ROOT_PATHS: ReadonlySet<string> = new Set([
  "abo",
  "aktion",
  "alle",
  "bestellung",
  "bewerten",
  "bewertung",
  "bewertungen",
  "blog",
  "chatgpt-feed",
  "download",
  "einwilligung",
  "gewaehrleistung",
  "kasse",
  "konto",
  "kategorie",
  "kaufen",
  "kuendigen",
  "merkliste",
  "newsletter",
  "produkt",
  "rabattlink",
  "seite",
  "suche",
  "vertrag-widerrufen",
  "vorschau",
  "wieder-da",
  "zahlung",
  // Rechtsseiten (LEGAL_PAGES)
  "impressum",
  "agb",
  "widerruf",
  "datenschutz",
  "versand-zahlung",
  // Dateien und Technik am Proxy vorbei
  "media",
  "health",
  "tls-check",
  "api",
]);

/**
 * Adresse einer Inhaltsseite: direkt hinter der Domain (/ueber-uns), damit Adressen aus einem
 * Umzug gleich bleiben; nur Namen, die der Shop selbst braucht, unter /seite/. Beiträge: /blog/.
 */
export function contentPath(kind: "page" | "post", slug: string): string {
  if (kind === "post") return `/blog/${slug}`;
  return RESERVED_ROOT_PATHS.has(slug) ? `/seite/${slug}` : `/${slug}`;
}

/** Längste Seitenadresse; ältere Importe kürzten auf 40 Zeichen */
export const CONTENT_SLUG_MAX = 80;

export const CONTENT_LIMITS = { title: 120, excerpt: 300, body: 100_000 } as const;

/** Erlaubtes Linkziel: http(s), mailto oder eigener Pfad – sonst null */
export function safeHref(href: string): string | null {
  const v = href.trim();
  if (/^\/(?![/\\])[^\s]*$/.test(v)) return v;
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(v)) return v;
  if (/^https?:\/\/[^\s]+$/i.test(v)) return v;
  return null;
}

/** Bilder nur aus dem eigenen Speicher (/media/…) – fremde Hosts sperrt ohnehin die CSP */
export function safeImage(src: string): string | null {
  const v = src.trim();
  return /^\/media\/[A-Za-z0-9/_.-]+\.(webp|avif|png|jpe?g)$/.test(v) && !v.includes("..")
    ? v
    : null;
}

const EMBED_ID: Record<EmbedKind, RegExp> = {
  youtube: /^[A-Za-z0-9_-]{11}$/,
  vimeo: /^\d{5,12}$/,
  maps: /^[^\n()<>]{2,200}$/,
};

export type VideoKind = "youtube" | "vimeo";

/**
 * YouTube- oder Vimeo-Link → Anbieter und ID (Sprint Q10). Nimmt die üblichen Formen: watch?v=,
 * youtu.be/, shorts/, embed/, live/, youtube-nocookie.com, vimeo.com/123, player.vimeo.com/video/123
 * und eine reine YouTube-ID. Alles andere: null.
 */
export function parseVideoLink(input: string): { kind: VideoKind; id: string } | null {
  const v = input.trim();
  if (EMBED_ID.youtube.test(v)) return { kind: "youtube", id: v };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
  const parts = url.pathname.split("/").filter(Boolean);
  let id: string | undefined;
  if (host === "youtu.be") id = parts[0];
  else if (
    host === "youtube.com" ||
    host === "youtube-nocookie.com" ||
    host === "music.youtube.com"
  )
    id =
      parts[0] === "watch"
        ? (url.searchParams.get("v") ?? undefined)
        : ["embed", "shorts", "live", "v"].includes(parts[0] ?? "")
          ? parts[1]
          : undefined;
  if (id !== undefined) return EMBED_ID.youtube.test(id) ? { kind: "youtube", id } : null;
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const vid = [...parts].reverse().find((p) => /^\d+$/.test(p));
    return vid && EMBED_ID.vimeo.test(vid) ? { kind: "vimeo", id: vid } : null;
  }
  return null;
}

/** Vorschaubild eines YouTube-/Vimeo-Videos vom eigenen Server (/media/_video, Sprint Q10) */
export const videoPosterUrl = (kind: VideoKind, id: string) =>
  `/media/_video/${kind}/${encodeURIComponent(id)}`;

/** Gültige ID für diesen Anbieter? */
export const validVideoId = (kind: VideoKind, id: string) => EMBED_ID[kind].test(id);

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push({ type: "text", text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ type: "bold", text: m[1] });
    else {
      const href = safeHref(m[3]!);
      out.push(href ? { type: "link", text: m[2]!, href } : { type: "text", text: m[2]! });
    }
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

export function parseContent(source: string): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  for (const chunk of source.replace(/\r\n/g, "\n").split(/\n{2,}/)) {
    const lines = chunk
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim() !== "");
    let paragraph: Inline[][] = [];
    let list: { type: "ul" | "ol"; items: Inline[][] } | null = null;
    const flush = () => {
      if (paragraph.length) blocks.push({ type: "p", lines: paragraph });
      if (list?.items.length) blocks.push(list);
      paragraph = [];
      list = null;
    };
    for (const raw of lines) {
      const line = raw.trim();
      const img = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(line);
      const embed = /^@(youtube|vimeo|maps)\((.+)\)$/.exec(line);
      if (line.startsWith("## ")) {
        flush();
        blocks.push({ type: "h3", text: line.slice(3).trim() });
      } else if (line.startsWith("# ")) {
        flush();
        blocks.push({ type: "h2", text: line.slice(2).trim() });
      } else if (img) {
        flush();
        const src = safeImage(img[2]!);
        if (src) blocks.push({ type: "img", src, alt: img[1]!.trim() });
      } else if (embed) {
        flush();
        const kind = embed[1] as EmbedKind;
        const id = embed[2]!.trim();
        if (EMBED_ID[kind].test(id)) blocks.push({ type: "embed", kind, id });
      } else if (/^[-*] /.test(line) || /^\d+[.)] /.test(line)) {
        const type = /^\d/.test(line) ? "ol" : "ul";
        if (paragraph.length) {
          blocks.push({ type: "p", lines: paragraph });
          paragraph = [];
        }
        if (list && list.type !== type) {
          blocks.push(list);
          list = null;
        }
        list ??= { type, items: [] };
        list.items.push(parseInline(line.replace(/^([-*]|\d+[.)]) /, "")));
      } else {
        if (list) {
          blocks.push(list);
          list = null;
        }
        paragraph.push(parseInline(line));
      }
    }
    flush();
  }
  return blocks;
}

/** Reiner Text (Kurzbeschreibung, Suche): ohne Auszeichnung, gekürzt */
export function plainText(source: string, max = 160): string {
  const line = (inline: Inline[]) => inline.map((i) => i.text).join("");
  const text = parseContent(source)
    .flatMap((b) =>
      b.type === "p"
        ? b.lines.map(line)
        : b.type === "ul" || b.type === "ol"
          ? b.items.map(line)
          : b.type === "h2" || b.type === "h3"
            ? [b.text]
            : [],
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
