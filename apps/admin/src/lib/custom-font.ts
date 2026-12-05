import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolveInside } from "@wawisys/media";
import { STORAGE_ROOT, tenantDir } from "./storage";

/*
 * Eigene Schrift eines Shops (Theme v3, Sprint G4; ENTSCHEIDUNGEN 43): nur WOFF2, höchstens 1 MB,
 * der Händler bestätigt die Lizenz. Ausgeliefert vom eigenen Server unter /media (CSP font-src
 * 'self'), nie von fremden Hosts.
 */

export const MAX_FONT_BYTES = 1024 * 1024;

export class FontError extends Error {}

/** WOFF2 beginnt mit „wOF2“ – alles andere (TTF, OTF, WOFF 1, Skripte) wird abgelehnt */
export function isWoff2(data: Uint8Array): boolean {
  return data.length > 48 && String.fromCharCode(...data.subarray(0, 4)) === "wOF2";
}

/** Anzeigename aus dem Dateinamen („Brand-Sans-Bold.woff2“ → „Brand Sans Bold“) */
export function fontName(filename: string): string {
  const base = path.basename(filename).replace(/\.woff2$/i, "");
  const name = base
    .replace(/[_-]+/g, " ")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .trim();
  return name.slice(0, 60) || "Eigene Schrift";
}

/** Prüfen und speichern; zurück kommt der Pfad im Speicher (tenants/<id>/fonts/<zufall>.woff2) */
export async function storeFont(
  tenantId: string,
  file: { name: string; data: Uint8Array },
): Promise<{ name: string; path: string }> {
  if (file.data.length > MAX_FONT_BYTES) throw new FontError("Die Schrift ist größer als 1 MB.");
  if (!isWoff2(file.data)) {
    throw new FontError("Bitte die Schrift als WOFF2 hochladen (TTF/OTF vorher umwandeln).");
  }
  const relative = path.posix.join(
    tenantDir(tenantId),
    "fonts",
    `${randomBytes(8).toString("hex")}.woff2`,
  );
  const target = resolveInside(STORAGE_ROOT, relative);
  if (!target) throw new FontError("Speicherort ungültig.");
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, file.data);
  return { name: fontName(file.name), path: relative };
}

export async function removeFont(relative: string): Promise<void> {
  const target = resolveInside(STORAGE_ROOT, relative);
  if (target) await rm(target, { force: true });
}
