/*
 * CSV für Excel: Semikolon, UTF-8 mit BOM (sonst zeigt Excel Umlaute falsch), CRLF.
 * Zellen, die mit = + - @ beginnen, bekommen ein Hochkomma vorangestellt – sonst führt Excel sie
 * als Formel aus (CSV-Injection, z. B. ein präparierter Kundenname).
 */
export function csvCell(value: string | number | null | undefined, delimiter = ";"): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return text.includes(delimiter) || /["\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** `delimiter` „,“ für Dateien, die andere Systeme einlesen (z. B. der Judge.me-Export) */
export function toCsv(rows: (string | number | null | undefined)[][], delimiter = ";"): string {
  return (
    "﻿" + rows.map((r) => r.map((c) => csvCell(c, delimiter)).join(delimiter)).join("\r\n") + "\r\n"
  );
}
