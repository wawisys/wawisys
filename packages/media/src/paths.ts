import path from "node:path";

/*
 * Ablage im Dateisystem (STORAGE_DIR, auf mittwald das Volume `storage`, das Admin und
 * Storefront teilen). Pfade sind relativ und passen später 1:1 als Schlüssel für Object Storage.
 */

/** Liegt `relative` sicher unter `root`? (Kein „..“, kein absoluter Pfad.) */
export function resolveInside(root: string, relative: string): string | null {
  const base = path.resolve(root);
  const target = path.resolve(base, relative);
  return target.startsWith(base + path.sep) ? target : null;
}

export const MIME_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
} as const;

export type ImageExt = keyof typeof MIME_TYPES;

/** Eigene Schriften der Shops (Theme v3, Sprint G4) – nur WOFF2 */
export const FONT_TYPES = { woff2: "font/woff2" } as const;

export function mimeFor(file: string): string | null {
  const ext = path.extname(file).slice(1);
  return MIME_TYPES[ext as ImageExt] ?? FONT_TYPES[ext as keyof typeof FONT_TYPES] ?? null;
}
