/*
 * Kleines Markdown für Blogbeiträge – ohne zusätzliche Abhängigkeit und ohne HTML im Text:
 * Absätze, „## “ und „### “, Listen („- “ bzw. „1. “), **fett** und [Link](adresse).
 * Das Ergebnis ist eine Struktur, die components/blog/markdown.tsx als React-Elemente ausgibt.
 */

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; text: string }
  | { type: "link"; text: string; href: string };

export type Block =
  { type: "h2" | "h3" | "p"; content: Inline[] } | { type: "ul" | "ol"; items: Inline[][] };

const INLINE = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const index = match.index ?? 0;
    if (index > last) out.push({ type: "text", text: text.slice(last, index) });
    if (match[1] !== undefined) out.push({ type: "strong", text: match[1] });
    else out.push({ type: "link", text: match[2] ?? "", href: match[3] ?? "" });
    last = index + match[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

const BULLET = /^- (.*)$/;
const NUMBERED = /^\d+\. (.*)$/;

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { type: "ul" | "ol"; items: Inline[][] } | null = null;

  const flush = () => {
    if (paragraph.length) {
      blocks.push({ type: "p", content: parseInline(paragraph.join(" ")) });
      paragraph = [];
    }
    if (list) {
      blocks.push(list);
      list = null;
    }
  };

  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (line.startsWith("### ") || line.startsWith("## ")) {
      flush();
      const level = line.startsWith("### ") ? "h3" : "h2";
      blocks.push({ type: level, content: parseInline(line.replace(/^#+ /, "")) });
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const item = bullet?.[1] ?? numbered?.[1];
    if (item !== undefined) {
      const type = bullet ? "ul" : "ol";
      if (paragraph.length || (list && list.type !== type)) flush();
      list ??= { type, items: [] };
      list.items.push(parseInline(item));
      continue;
    }
    if (list) {
      // Fortsetzungszeile eines Listenpunkts
      const items = list.items;
      const lastItem = items[items.length - 1];
      if (lastItem) items[items.length - 1] = [...lastItem, ...parseInline(` ${line}`)];
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}

/** Reiner Text eines Beitrags, z. B. für die Lesezeit */
export function plainText(blocks: Block[]): string {
  const inline = (parts: Inline[]) => parts.map((part) => part.text).join("");
  return blocks
    .map((block) => ("items" in block ? block.items.map(inline).join(" ") : inline(block.content)))
    .join(" ");
}

/** Lesezeit in Minuten bei 200 Wörtern je Minute, mindestens 1 */
export function readingMinutes(blocks: Block[]): number {
  const words = plainText(blocks).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}
