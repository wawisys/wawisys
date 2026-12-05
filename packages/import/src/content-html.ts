/*
 * Umzug von Inhaltsseiten und Blog (Phase U, U3b): HTML aus dem alten System → Textformat der
 * Inhaltsseiten (packages/db content-rules.ts). Ohne Parser-Bibliothek: Wir brauchen nur
 * Überschriften, Absätze, fett, Links, Listen, Bilder und eingebettete Videos/Karten – alles
 * andere wird Text oder fällt weg. Bilder kommen als Platzhalter „wws-image:N“ heraus; der Job
 * lädt sie in den eigenen Speicher und setzt die Pfade ein.
 */

export interface ConvertedContent {
  body: string;
  /** Bilder in Reihenfolge (absolute URLs); im Text als ![alt](wws-image:N) */
  images: string[];
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  bdquo: "„",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
  euro: "€",
  auml: "ä",
  ouml: "ö",
  uuml: "ü",
  Auml: "Ä",
  Ouml: "Ö",
  Uuml: "Ü",
  szlig: "ß",
  copy: "©",
  reg: "®",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n =
        code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[code] ?? m;
  });
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g,
  )) {
    out[m[1]!.toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? "");
  }
  return out;
}

/** Blöcke, deren Inhalt nie in den Text gehört */
const DROP =
  /<(script|style|noscript|svg|template|form|nav|header|footer|aside|button|select|textarea)\b[\s\S]*?<\/\1>/gi;

const BLOCK = new Set([
  "p",
  "div",
  "section",
  "article",
  "main",
  "blockquote",
  "figure",
  "figcaption",
  "table",
  "tr",
  "td",
  "th",
  "dl",
  "dt",
  "dd",
  "pre",
  "address",
  "details",
  "summary",
]);

/** Einbettungen: YouTube, Vimeo, Google Maps → @youtube(…), @vimeo(…), @maps(…) */
export function embedFor(src: string): string | null {
  const yt =
    /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(
      src,
    );
  if (yt) return `@youtube(${yt[1]})`;
  const vimeo = /vimeo\.com\/(?:video\/)?(\d{5,12})/.exec(src);
  if (vimeo) return `@vimeo(${vimeo[1]})`;
  if (/google\.[a-z.]+\/maps/.test(src)) {
    try {
      const u = new URL(src);
      const q = u.searchParams.get("q") ?? u.searchParams.get("query");
      if (q && /^[^\n()<>]{2,200}$/.test(q)) return `@maps(${q})`;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * HTML → Textformat. `base` löst relative Links und Bilder auf; Links auf denselben Host werden
 * zu Pfaden (die Weiterleitungen des Umzugs führen sie dann ins neue Ziel).
 */
export function htmlToContent(html: string, base: string): ConvertedContent {
  const origin = new URL(base).origin;
  const images: string[] = [];
  const lines: string[] = [];
  let inline = "";
  const lists: { type: "ul" | "ol"; n: number }[] = [];
  let link: { href: string | null; text: string } | null = null;
  let heading: string | null = null;

  const push = (line: string) => {
    const text = line.replace(/[ \t\u00a0]+/g, " ").trim();
    if (text) lines.push(text);
  };
  const flush = () => {
    if (!inline.trim()) {
      inline = "";
      return;
    }
    if (heading) push(`${heading}${inline.replace(/\*\*/g, "")}`);
    else if (lists.length > 0) {
      const top = lists.at(-1)!;
      push(top.type === "ol" ? `${top.n}. ${inline}` : `- ${inline}`);
    } else {
      push(inline);
      lines.push("");
    }
    inline = "";
  };
  const resolve = (href: string | undefined): string | null => {
    if (!href) return null;
    try {
      const u = new URL(href, base);
      if (u.protocol === "mailto:") return u.href;
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      return u.origin === origin ? `${u.pathname}${u.search}` || "/" : u.href;
    } catch {
      return null;
    }
  };

  const source = html.replace(/<!--[\s\S]*?-->/g, "").replace(DROP, " ");
  for (const m of source.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>|([^<]+)/g)) {
    if (m[4] !== undefined) {
      // WordPress-Shortcodes ([woocommerce_cart], [contact-form-7 id="1"]) sind kein Text
      const text = decodeEntities(m[4])
        .replace(/\[\/?[a-z][a-z0-9_-]*(?:\s+[^\]]*)?\]/gi, "")
        .replace(/\s+/g, " ");
      if (link) link.text += text;
      else inline += text;
      continue;
    }
    const closing = m[1] === "/";
    const name = m[2]!.toLowerCase();
    const a = closing ? {} : attrs(m[0]);
    if (/^h[1-6]$/.test(name)) {
      flush();
      if (lists.length) lists.length = 0;
      heading = closing ? null : name === "h1" || name === "h2" ? "# " : "## ";
      if (closing) lines.push("");
    } else if (name === "ul" || name === "ol") {
      flush();
      if (closing) {
        lists.pop();
        if (lists.length === 0) lines.push("");
      } else lists.push({ type: name, n: 0 });
    } else if (name === "li") {
      flush();
      if (!closing && lists.length) lists.at(-1)!.n++;
    } else if (name === "br") {
      if (lists.length || heading) inline += " ";
      else flush();
    } else if (name === "strong" || name === "b") {
      if (link) continue;
      inline += "**";
    } else if (name === "a") {
      if (!closing) link = { href: resolve(a.href), text: "" };
      else if (link) {
        const text = link.text.replace(/\s+/g, " ").trim();
        if (text) inline += link.href ? `[${text.replace(/[[\]]/g, "")}](${link.href})` : text;
        link = null;
      }
    } else if (name === "img") {
      const src = resolve(
        a["data-src"] ?? a["data-lazy-src"] ?? (a.src?.startsWith("data:") ? undefined : a.src),
      );
      if (src && /^https?:/.test(src) === false && src.startsWith("/")) {
        images.push(`${origin}${src}`);
      } else if (src && /^https?:/.test(src)) images.push(src);
      else continue;
      flush();
      const alt = (a.alt ?? "")
        .replace(/[[\]()\n]/g, "")
        .trim()
        .slice(0, 120);
      push(`![${alt}](wws-image:${images.length - 1})`);
      lines.push("");
    } else if (name === "iframe") {
      const embed = a.src ? embedFor(a.src) : null;
      if (embed) {
        flush();
        push(embed);
        lines.push("");
      }
    } else if (BLOCK.has(name)) {
      flush();
    }
  }
  flush();
  const body = lines
    .join("\n")
    // leere fette Paare und doppelte Sternchen aus verschachtelten Tags entfernen
    .replace(/\*\*\s*\*\*/g, "")
    // Leerzeichen innerhalb eines fetten Paares nach außen: „** text **“ → „ **text** “
    .replace(/\*\*([^*\n]+?)\*\*/g, (_, inner: string) => {
      const lead = /^\s*/.exec(inner)![0];
      const trail = /\s*$/.exec(inner)![0];
      const core = inner.trim();
      return core ? `${lead}**${core}**${trail}` : `${lead}${trail}`;
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { body, images };
}

/* ---------------- Einzelne Seite (Sitemap-Weg) ---------------- */

export interface ExtractedPage {
  title: string;
  html: string;
  /** Veröffentlichungsdatum, wenn die Seite eins nennt (Blog) */
  date: Date | null;
  description: string;
}

/** Hauptinhalt einer Seite: <main>, <article> oder ein typischer Inhaltsbereich */
export function extractMain(html: string): ExtractedPage {
  const meta = (name: string) => {
    for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
      const a = attrs(m[0]);
      if ((a.property ?? a.name ?? "").toLowerCase() === name) return a.content ?? null;
    }
    return null;
  };
  const strip = (s: string) =>
    decodeEntities(s.replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const ogTitle = meta("og:title");
  const title =
    (h1 ? strip(h1[1]!) : "") ||
    ogTitle ||
    (titleTag ? strip(titleTag[1]!).split(/ [|–-] /)[0]! : "");

  const candidates = [
    /<article\b[^>]*>([\s\S]*?)<\/article>/i,
    /<main\b[^>]*>([\s\S]*?)<\/main>/i,
    /<div\b[^>]*class="[^"]*\b(?:entry-content|page-content|post-content|rte|article__content|cms-page|content-main)\b[^"]*"[^>]*>([\s\S]*)/i,
  ];
  let main = html;
  for (const re of candidates) {
    const m = re.exec(html);
    if (m) {
      main = m[m.length - 1]!;
      break;
    }
  }
  // Die Überschrift steht als Titel schon fest
  main = main.replace(/<h1\b[^>]*>[\s\S]*?<\/h1>/i, "");
  const time = /<time\b[^>]*datetime="([^"]+)"/i.exec(html)?.[1] ?? meta("article:published_time");
  const date = time ? new Date(time) : null;
  return {
    title,
    html: main,
    date: date && !Number.isNaN(date.getTime()) ? date : null,
    description: meta("description") ?? meta("og:description") ?? "",
  };
}

/* ---------------- Sitemap und Einordnung ---------------- */

/** Adressen aus einer Sitemap bzw. einem Sitemap-Index */
export function parseSitemap(xml: string): { pages: string[]; sitemaps: string[] } {
  const locs = (tag: string) =>
    [
      ...xml.matchAll(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<loc>\\s*([^<\\s]+)\\s*</loc>`, "gi")),
    ].map((m) => decodeEntities(m[1]!));
  return { pages: locs("url"), sitemaps: locs("sitemap") };
}

/** Teil-Sitemaps, die Inhalte statt Artikel enthalten (Shopify, WordPress/Yoast, Shopware) */
export function contentSitemap(url: string): boolean {
  const name = url.toLowerCase();
  if (
    /product|collection|categor|produkt|kategorie|shop|tag|author|attachment|image|media/.test(name)
  )
    return false;
  return true;
}

/** Ist das eine Inhaltsseite (keine Artikel, Kategorien, Konto, Warenkorb …)? */
export function contentPath(path: string): boolean {
  const p = path.toLowerCase();
  if (p === "/" || p === "") return false;
  return !/\/(products?|produkt|collections?|categor(y|ies)|kategorie|shop|cart|warenkorb|checkout|kasse|account|konto|my-account|mein-konto|wishlist|wunschliste|search|suche|tag|author|feed|wp-|cdn\/|login|register)(\/|$|\?)/.test(
    p,
  );
}

/** Blogbeitrag statt Seite? Pfade wie /blogs/…/…, /blog/…, /news/…, /JJJJ/MM/… */
export function blogPath(path: string): boolean {
  return /^\/(blogs?\/[^/]+\/[^/]+|blog\/[^/]+|news\/[^/]+|magazin\/[^/]+|\d{4}\/\d{2}\/)/i.test(
    path,
  );
}

const LEGAL =
  /impressum|imprint|agb|gesch(ae|ä)ftsbedingungen|terms|datenschutz|privacy|widerruf|withdrawal|revocation|cancellation-policy|refund|versand|shipping-policy|zahlung/i;

/** Rechtsseite? Kommt nur als Entwurf mit Hinweis (Rechtstexte verantwortet der Händler) */
export function legalPage(path: string, title: string): boolean {
  return LEGAL.test(path) || LEGAL.test(title);
}
