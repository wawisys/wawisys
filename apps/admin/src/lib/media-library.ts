import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { recordMediaAsset, withTenant } from "@wawisys/db";
import { resolveInside, type ProcessedImage } from "@wawisys/media";
import { db } from "./db";
import { STORAGE_ROOT, tenantDir } from "./storage";

/*
 * Medienbibliothek (Phase W): Bilder, die für Design, Shop-Editor, Seiten und Blog hochgeladen
 * wurden. Jedes Bild sind mehrere Dateien `<hex>-<breite>.webp` und `.avif` in
 * `tenants/<id>/theme` bzw. `…/content` (storeImage in @wawisys/media); Name, Alt-Text und Maße
 * stehen in `media_assets` – ältere Bilder ohne Zeile zeigt die Bibliothek trotzdem.
 * Produktbilder kommen aus product_images dazu; Logos und Bewertungsfotos bleiben außen vor.
 */

export const MEDIA_FOLDERS = {
  theme: "Design",
  content: "Seiten und Blog",
} as const;
export type MediaFolder = keyof typeof MEDIA_FOLDERS;

/** Frische Uploads bleiben stehen: Der Editor lädt hoch, bevor er den Entwurf speichert */
export const KEEP_NEW_MS = 24 * 60 * 60 * 1000;

export interface MediaFile {
  /** Pfad ohne Breite und Endung, wie im Design gespeichert */
  basePath: string;
  folder: MediaFolder;
  widths: number[];
  bytes: number;
  createdAt: Date;
}

const FILE = /^([0-9a-f]{16})-(\d{1,5})\.(webp|avif)$/;

interface Entry {
  name: string;
  size: number;
  mtime: Date;
}

/** Dateien eines Ordners zu Bildern bündeln (rein, getestet) */
export function groupFiles(dir: string, folder: MediaFolder, entries: Entry[]): MediaFile[] {
  const images = new Map<string, MediaFile>();
  for (const entry of entries) {
    const match = FILE.exec(entry.name);
    if (!match) continue;
    const [, id, width] = match;
    const basePath = path.posix.join(dir, id!);
    const image = images.get(basePath) ?? {
      basePath,
      folder,
      widths: [],
      bytes: 0,
      createdAt: entry.mtime,
    };
    const w = Number(width);
    if (!image.widths.includes(w)) image.widths.push(w);
    image.bytes += entry.size;
    if (entry.mtime < image.createdAt) image.createdAt = entry.mtime;
    images.set(basePath, image);
  }
  for (const image of images.values()) image.widths.sort((a, b) => a - b);
  return [...images.values()];
}

/** Alle Bilder der Firma, neueste zuerst */
export async function listMedia(tenantId: string): Promise<MediaFile[]> {
  const result: MediaFile[] = [];
  for (const folder of Object.keys(MEDIA_FOLDERS) as MediaFolder[]) {
    const dir = path.posix.join(tenantDir(tenantId), folder);
    const target = resolveInside(STORAGE_ROOT, dir);
    if (!target) continue;
    let names: string[];
    try {
      names = await readdir(target);
    } catch {
      continue; // Ordner gibt es noch nicht
    }
    const entries: Entry[] = [];
    for (const name of names) {
      if (!FILE.test(name)) continue;
      const info = await stat(path.join(target, name)).catch(() => null);
      if (info?.isFile()) entries.push({ name, size: info.size, mtime: info.mtime });
    }
    result.push(...groupFiles(dir, folder, entries));
  }
  return result.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Gehört der Pfad zu den Medien dieser Firma? (Schutz vor fremden Pfaden aus dem Formular) */
export function isOwnMediaPath(tenantId: string, basePath: string): MediaFolder | null {
  for (const folder of Object.keys(MEDIA_FOLDERS) as MediaFolder[]) {
    const dir = path.posix.join(tenantDir(tenantId), folder);
    if (new RegExp(`^${dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/[0-9a-f]{16}$`).test(basePath)) {
      return folder;
    }
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
}

/** Dateiname ohne Endung als Name in der Bibliothek */
export function mediaName(fileName: string): string {
  return fileName
    .trim()
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, 120);
}

/** Hochgeladenes Bild in der Bibliothek festhalten – damit es Editor und Claude anbieten */
export async function rememberUpload(
  tenantId: string,
  image: ProcessedImage,
  fileName: string,
): Promise<void> {
  await withTenant(db, tenantId, (tx) =>
    recordMediaAsset(tx, tenantId, {
      basePath: image.basePath,
      name: mediaName(fileName),
      widths: image.widths,
      width: image.width,
      height: image.height,
    }),
  );
}
