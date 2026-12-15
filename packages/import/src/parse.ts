import Papa from "papaparse";
import { readSheet } from "read-excel-file/node";
import { assertSafeZip, ZipGuardError } from "./zip-guard.js";

/** Eingelesene Tabelle: Kopfzeile und Datenzeilen, alle Zellen als getrimmter Text. */
export interface Table {
  headers: string[];
  rows: string[][];
}

export const MAX_ROWS = 20_000;

export class ParseError extends Error {}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function finish(raw: unknown[][]): Table {
  const [head, ...body] = raw;
  if (!head) throw new ParseError("Die Datei ist leer.");
  const headers = head.map(cellText);
  if (headers.every((h) => h === ""))
    throw new ParseError("Die erste Zeile enthält keine Spaltennamen.");
  const rows = body
    .map((r) => headers.map((_, i) => cellText(r[i])))
    .filter((r) => r.some((c) => c !== ""));
  if (rows.length === 0) throw new ParseError("Die Datei enthält keine Datenzeilen.");
  if (rows.length > MAX_ROWS)
    throw new ParseError(`Höchstens ${MAX_ROWS.toLocaleString("de-DE")} Zeilen pro Import.`);
  return { headers, rows };
}

/**
 * CSV (Trennzeichen automatisch: „;“ aus deutschem Excel, „,“, Tab) oder XLSX (erstes Blatt).
 * Kodierung: UTF-8, eine BOM wird entfernt; Excel-CSV in Windows-1252 wird erkannt, wenn UTF-8
 * ungültige Zeichen ergäbe.
 */
export async function parseTable(buffer: Buffer, filename: string): Promise<Table> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".xlsx")) {
    try {
      assertSafeZip(buffer);
    } catch (error) {
      if (error instanceof ZipGuardError) throw new ParseError(error.message);
      throw error;
    }
    try {
      // Erstes Tabellenblatt
      return finish((await readSheet(buffer, 1)) as unknown[][]);
    } catch (error) {
      if (error instanceof ParseError) throw error;
      throw new ParseError("Die Excel-Datei konnte nicht gelesen werden.");
    }
  }
  if (!lower.endsWith(".csv") && !lower.endsWith(".txt")) {
    throw new ParseError("Erlaubt sind CSV- und XLSX-Dateien.");
  }
  let text = new TextDecoder("utf-8").decode(buffer);
  if (text.includes("�")) text = new TextDecoder("windows-1252").decode(buffer);
  text = text.replace(/^\uFEFF/, "");
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [";", ",", "\t", "|"],
  });
  if (parsed.errors.some((e) => e.type === "Quotes")) {
    throw new ParseError(
      `Fehlerhafte Anführungszeichen in Zeile ${(parsed.errors[0]?.row ?? 0) + 1}.`,
    );
  }
  return finish(parsed.data);
}
