/*
 * Blöcke von Apps im Shop (Sprint F3): Regeln ohne Datenbank. Eine App liefert Daten, kein HTML –
 * Titel, Text im Format der Inhaltsseiten, eine Tabelle und auf Wunsch eine interaktive Seite, die
 * erst nach einem Klick des Besuchers lädt. Der Shop stellt alles in seinem eigenen Design dar.
 */

export const BLOCK_POSITIONS = {
  product_top: "Artikelseite, vor der Beschreibung",
  product_bottom: "Artikelseite, nach der Beschreibung",
} as const;
export type BlockPosition = keyof typeof BLOCK_POSITIONS;

export function isBlockPosition(value: unknown): value is BlockPosition {
  return typeof value === "string" && Object.hasOwn(BLOCK_POSITIONS, value);
}

export interface AppBlockContent {
  title: string | null;
  text: string | null;
  table: { columns: string[]; rows: string[][] } | null;
  embed: { url: string; label: string; height: number } | null;
}

export const BLOCK_LIMITS = {
  /** Antwort der App in Zeichen */
  response: 32_000,
  title: 80,
  text: 3_000,
  columns: 8,
  rows: 40,
  cell: 80,
  label: 40,
} as const;

const MINUTE = 60;
/** Wie lange ein Block gilt, wenn die App nichts sagt, und die Grenzen für ihre Angabe (Sekunden) */
export const BLOCK_TTL = { default: 60 * MINUTE, min: 5 * MINUTE, max: 24 * 60 * MINUTE } as const;
/** Nach einem Fehler neuer Versuch (Sekunden); der letzte gute Stand bleibt so lange sichtbar */
export const BLOCK_RETRY = 15 * MINUTE;
export const BLOCK_STALE_DAYS = 7;

/** Gültigkeit aus `Cache-Control: max-age=…` der App, in den erlaubten Grenzen */
export function blockTtl(cacheControl: string | null): number {
  const age = /(?:^|[\s,])max-age=(\d{1,9})/i.exec(cacheControl ?? "")?.[1];
  if (age === undefined) return BLOCK_TTL.default;
  return Math.min(BLOCK_TTL.max, Math.max(BLOCK_TTL.min, Number(age)));
}

/** Einzeiliger Text ohne Steuer- und Richtungszeichen; null = fehlt, false = falsche Form */
function line(value: unknown, max: number): string | null | false {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" && typeof value !== "number") return false;
  const text = String(value)
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .trim();
  return text.length > max ? false : text || null;
}

/**
 * Text einer App: dasselbe Format wie Inhaltsseiten, aber ohne Einbettungen und Bilder, und
 * Überschriften höchstens als Unterpunkt des Blocks.
 */
function cleanText(text: string): string | null {
  return (
    text
      .replace(/\r\n?/g, "\n")
      .replace(/[^\P{Cc}\n]|\p{Cf}/gu, "")
      .split("\n")
      .filter((l) => !/^\s*(@\w+\(|!\[)/.test(l))
      .map((l) => l.replace(/^(\s*)# /, "$1## "))
      .join("\n")
      .trim() || null
  );
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Antwort der App prüfen: Inhalt, null = kein Block für diesen Artikel, string = Meldung */
export function readAppBlock(raw: string, blockUrl: string): AppBlockContent | null | string {
  if (raw.length > BLOCK_LIMITS.response) return "Die Antwort ist zu groß.";
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return "Die Antwort ist kein gültiges JSON.";
  }
  if (!record(data)) return "Die Antwort muss ein JSON-Objekt sein.";
  const title = line(data.title, BLOCK_LIMITS.title);
  if (title === false) return `„title“ ist zu lang (höchstens ${BLOCK_LIMITS.title} Zeichen).`;

  let text: string | null = null;
  if (data.text !== undefined && data.text !== null) {
    if (typeof data.text !== "string" || data.text.length > BLOCK_LIMITS.text)
      return `„text“ darf höchstens ${BLOCK_LIMITS.text} Zeichen haben.`;
    text = cleanText(data.text);
  }

  let table: AppBlockContent["table"] = null;
  if (data.table !== undefined && data.table !== null) {
    const t = data.table;
    if (!record(t) || !Array.isArray(t.columns) || !Array.isArray(t.rows))
      return "„table“ braucht „columns“ und „rows“.";
    if (t.columns.length === 0 || t.columns.length > BLOCK_LIMITS.columns)
      return `„table“ darf höchstens ${BLOCK_LIMITS.columns} Spalten haben.`;
    if (t.rows.length > BLOCK_LIMITS.rows)
      return `„table“ darf höchstens ${BLOCK_LIMITS.rows} Zeilen haben.`;
    const cells = (row: unknown): string[] | null => {
      if (!Array.isArray(row) || row.length !== (t.columns as unknown[]).length) return null;
      const out = row.map((c) => line(c, BLOCK_LIMITS.cell));
      return out.includes(false) ? null : out.map((c) => c || "");
    };
    const columns = cells(t.columns);
    const rows = t.rows.map(cells);
    if (!columns || rows.includes(null))
      return `Jede Zeile in „table“ braucht gleich viele Felder mit höchstens ${BLOCK_LIMITS.cell} Zeichen.`;
    if (rows.length > 0) table = { columns, rows: rows as string[][] };
  }

  let embed: AppBlockContent["embed"] = null;
  if (data.embed !== undefined && data.embed !== null) {
    const e = data.embed;
    if (!record(e) || typeof e.url !== "string" || !URL.canParse(e.url))
      return "„embed“ braucht eine gültige „url“.";
    const url = new URL(e.url);
    // Nur die Adresse, der die Firma zugestimmt hat – sie steht auch in der CSP des Shops
    if (url.origin !== new URL(blockUrl).origin || url.username || url.password)
      return "„embed.url“ muss auf derselben Domain liegen wie der Shop-Block.";
    const label = line(e.label, BLOCK_LIMITS.label);
    if (label === false) return `„embed.label“ darf höchstens ${BLOCK_LIMITS.label} Zeichen haben.`;
    const height = typeof e.height === "number" && Number.isFinite(e.height) ? e.height : 400;
    embed = {
      url: url.toString(),
      label: label ?? "Inhalt laden",
      height: Math.round(Math.min(1_200, Math.max(120, height))),
    };
  }
  return text || table || embed ? { title, text, table, embed } : null;
}
