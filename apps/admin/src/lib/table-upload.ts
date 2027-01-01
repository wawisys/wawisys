import { z } from "zod";
import { parseTable, ParseError, type Table } from "@wawisys/import";

/*
 * Tabellen-Upload für die Importe je Kundengruppe (C17, C18). Die Datei kommt bei jedem Schritt
 * mit, gespeichert wird sie nicht.
 */

const MAX_BYTES = 2 * 1024 * 1024;

/** Ergebnis von Schritt 1: Spalten, Beispiele und vorgeschlagene Zuordnung */
export interface TableFile<Field extends string> {
  headers: string[];
  sample: string[][];
  rowCount: number;
  mapping: Partial<Record<Field, number>>;
}

/** Ergebnis von Probelauf und Import */
export interface TableResult {
  changes: number;
  problemCount: number;
  problems: { line: number; message: string }[];
  /** Hinweise, die den Import nicht aufhalten */
  notes: string[];
}

export async function readTable(form: FormData): Promise<Table | { error: string }> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Bitte eine Datei wählen." };
  if (file.size > MAX_BYTES) return { error: "Die Datei ist größer als 2 MB." };
  try {
    return await parseTable(Buffer.from(await file.arrayBuffer()), file.name);
  } catch (error) {
    if (error instanceof ParseError) return { error: error.message };
    throw error;
  }
}

export async function describeTable<Field extends string>(
  form: FormData,
  suggest: (headers: string[]) => Partial<Record<Field, number>>,
): Promise<TableFile<Field> | { error: string }> {
  const table = await readTable(form);
  if ("error" in table) return table;
  return {
    headers: table.headers,
    sample: table.rows.slice(0, 50),
    rowCount: table.rows.length,
    mapping: suggest(table.headers),
  };
}

/** Spaltenzuordnung aus dem Formular; null = ungültig */
export function readMapping<Field extends string>(
  form: FormData,
  fields: Record<Field, unknown>,
): Partial<Record<Field, number>> | null {
  const schema = z.partialRecord(
    z.enum(Object.keys(fields) as [Field, ...Field[]]),
    z.number().int().min(0).max(500),
  );
  try {
    const parsed = schema.safeParse(JSON.parse(String(form.get("mapping") ?? "{}")));
    return parsed.success ? (parsed.data as Partial<Record<Field, number>>) : null;
  } catch {
    return null;
  }
}

export function tableResult(
  changes: number,
  problems: { line: number; message: string }[],
  notes: string[],
): TableResult {
  const sorted = [...problems].sort((a, b) => a.line - b.line);
  return {
    changes,
    problemCount: sorted.length,
    problems: sorted.slice(0, 100).map(({ line, message }) => ({ line, message })),
    notes,
  };
}
