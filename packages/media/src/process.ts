import { randomBytes } from "node:crypto";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type Metadata } from "sharp";
import { resolveInside } from "./paths.js";
import { IMAGE_WIDTHS, type StoredImage } from "./srcset.js";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Größere Bilder werden abgelehnt (Speicher und Rechenzeit) */
const MAX_PIXELS = 50_000_000;
const ACCEPTED = new Set(["jpeg", "png", "webp", "avif", "gif", "tiff"]);

export class ImageError extends Error {}

export interface ProcessedImage extends StoredImage {
  width: number;
  height: number;
}

/**
 * Speichert ein Produktbild in mehreren Breiten als AVIF und WebP unter `<dir>/<zufall>`.
 * - Format wird mit sharp geprüft, nicht anhand von Dateiname oder Content-Type
 * - Ausrichtung aus EXIF wird angewendet, alle Metadaten (auch GPS) entfernt
 * - Nie hochskalieren: Breiten über dem Original entfallen, das Original selbst kommt dazu
 */
export async function storeImage(
  root: string,
  dir: string,
  input: Buffer,
): Promise<ProcessedImage> {
  if (input.length > MAX_UPLOAD_BYTES) throw new ImageError("Das Bild ist größer als 10 MB.");
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw new ImageError("Die Datei ist kein lesbares Bild (JPG, PNG, WebP oder AVIF).");
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) {
    throw new ImageError("Erlaubt sind JPG, PNG, WebP und AVIF.");
  }
  // EXIF-Orientierung 5–8 vertauscht Breite und Höhe
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = (rotated ? meta.height : meta.width) ?? 0;
  const height = (rotated ? meta.width : meta.height) ?? 0;
  if (!width || !height) throw new ImageError("Das Bild hat keine gültige Größe.");

  const widths = IMAGE_WIDTHS.filter((w) => w < width) as number[];
  if (widths.length === 0 || width <= 1920) widths.push(Math.min(width, 1920));
  const uniqueWidths = [...new Set(widths)].sort((a, b) => a - b);

  const basePath = path.posix.join(dir, randomBytes(8).toString("hex"));
  const target = resolveInside(root, basePath);
  if (!target) throw new ImageError("Ungültiger Speicherort.");
  await mkdir(path.dirname(target), { recursive: true });

  const base = sharp(input, { limitInputPixels: MAX_PIXELS }).rotate();
  const written: string[] = [];
  try {
    for (const w of uniqueWidths) {
      const resized = base.clone().resize({ width: w, withoutEnlargement: true });
      const webp = await resized.clone().webp({ quality: 80 }).toBuffer();
      const avif = await resized.clone().avif({ quality: 55, effort: 2 }).toBuffer();
      for (const [ext, data] of [
        ["webp", webp],
        ["avif", avif],
      ] as const) {
        const file = `${target}-${w}.${ext}`;
        await writeFile(file, data);
        written.push(file);
      }
    }
  } catch (error) {
    await Promise.all(written.map((f) => rm(f, { force: true })));
    throw error;
  }
  return { basePath, widths: uniqueWidths, width, height };
}

/** Alle Dateien eines gespeicherten Bildes löschen (fehlende stillschweigend überspringen). */
export async function removeImage(root: string, image: StoredImage): Promise<void> {
  // .jpg entsteht nur bei Bedarf (storedJpeg, Marktplätze)
  const files = image.widths.flatMap((w) => [
    `${image.basePath}-${w}.webp`,
    `${image.basePath}-${w}.avif`,
    `${image.basePath}-${w}.jpg`,
  ]);
  await Promise.all(
    files.map((f) => {
      const target = resolveInside(root, f);
      return target ? rm(target, { force: true }) : Promise.resolve();
    }),
  );
}

/**
 * Gespeichertes Bild unter `<dir>/<zufall>` kopieren (alle Breiten und Formate). Für das
 * Bannerbild aus einem Artikelbild: Löscht jemand den Artikel, bleibt das Banner heil.
 */
export async function copyImage(
  root: string,
  image: ProcessedImage,
  dir: string,
): Promise<ProcessedImage> {
  const basePath = path.posix.join(dir, randomBytes(8).toString("hex"));
  const target = resolveInside(root, basePath);
  if (!target) throw new ImageError("Ungültiger Speicherort.");
  await mkdir(path.dirname(target), { recursive: true });
  const written: string[] = [];
  try {
    for (const w of image.widths) {
      for (const ext of ["webp", "avif"]) {
        const source = resolveInside(root, `${image.basePath}-${w}.${ext}`);
        if (!source) throw new ImageError("Ungültiger Speicherort.");
        const file = `${target}-${w}.${ext}`;
        await copyFile(source, file);
        written.push(file);
      }
    }
  } catch (error) {
    await Promise.all(written.map((f) => rm(f, { force: true })));
    throw error;
  }
  return { ...image, basePath };
}

/** Logo: eine PNG-Datei (Transparenz bleibt), höchstens 1200 px breit, ohne Metadaten. */
export async function storeLogo(root: string, dir: string, input: Buffer): Promise<string> {
  if (input.length > 2 * 1024 * 1024) throw new ImageError("Das Logo ist größer als 2 MB.");
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw new ImageError("Erlaubt sind PNG, JPG und WebP.");
  }
  if (!meta.format || !["png", "jpeg", "webp"].includes(meta.format)) {
    throw new ImageError("Erlaubt sind PNG, JPG und WebP.");
  }
  const relative = path.posix.join(dir, `logo-${randomBytes(6).toString("hex")}.png`);
  const target = resolveInside(root, relative);
  if (!target) throw new ImageError("Ungültiger Speicherort.");
  await mkdir(path.dirname(target), { recursive: true });
  const png = await sharp(input)
    .rotate()
    .resize({ width: 1200, withoutEnlargement: true })
    .png()
    .toBuffer();
  await writeFile(target, png);
  return relative;
}

/**
 * Angebotsbanner (KI Automat Sprint 4): ein gespeichertes Bild als JPEG zum Einbetten in die
 * Vorlage (der Renderer kennt kein WebP/AVIF). null, wenn die Datei fehlt.
 */
export async function imageAsJpeg(
  root: string,
  image: StoredImage,
  wanted: number,
): Promise<Buffer | null> {
  const sorted = [...image.widths].sort((a, b) => a - b);
  const width = sorted.find((w) => w >= wanted) ?? sorted.at(-1);
  if (!width) return null;
  const file = resolveInside(root, `${image.basePath}-${width}.webp`);
  if (!file) return null;
  try {
    return await sharp(file, { limitInputPixels: MAX_PIXELS }).jpeg({ quality: 85 }).toBuffer();
  } catch {
    return null;
  }
}

/**
 * Gespeichertes Bild unbeschnitten in ein Format setzen (PNG): fertige Angebotsbanner (Sprint M16)
 * behalten ihren Text, der Rand bekommt die Hintergrundfarbe. null, wenn das Bild fehlt.
 */
export async function fitImagePng(
  root: string,
  image: StoredImage,
  size: { width: number; height: number },
  background: string,
): Promise<Buffer | null> {
  const sorted = [...image.widths].sort((a, b) => a - b);
  const width = sorted.find((w) => w >= size.width) ?? sorted.at(-1);
  if (!width) return null;
  const file = resolveInside(root, `${image.basePath}-${width}.webp`);
  if (!file) return null;
  try {
    return await sharp(file, { limitInputPixels: MAX_PIXELS })
      .resize({ width: size.width, height: size.height, fit: "contain", background })
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

/**
 * JPG zu einem gespeicherten Produktbild (`…-<Breite>.jpg`) aus dem WebP derselben Breite – für
 * Marktplätze, die kein WebP nehmen (OTTO). Einmal erzeugt, liegt es neben dem WebP; removeImage
 * räumt es mit ab. null, wenn es kein passendes WebP gibt.
 */
export async function storedJpeg(root: string, relative: string): Promise<Buffer | null> {
  if (!/-\d{2,5}\.jpg$/.test(relative)) return null;
  const source = resolveInside(root, relative.replace(/\.jpg$/, ".webp"));
  const target = resolveInside(root, relative);
  if (!source || !target) return null;
  let jpeg: Buffer;
  try {
    jpeg = await sharp(source, { limitInputPixels: MAX_PIXELS })
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .toColorspace("srgb")
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch {
    return null;
  }
  await writeFile(target, jpeg).catch(() => undefined);
  return jpeg;
}

/** Gerendertes Banner (PNG) als WebP und JPG unter `<basePath>.webp|.jpg` speichern */
export async function storeRendered(
  root: string,
  basePath: string,
  png: Buffer,
): Promise<{ webp: string; jpg: string }> {
  const target = resolveInside(root, basePath);
  if (!target) throw new ImageError("Ungültiger Speicherort.");
  await mkdir(path.dirname(target), { recursive: true });
  const image = sharp(png);
  await writeFile(`${target}.webp`, await image.clone().webp({ quality: 82 }).toBuffer());
  await writeFile(
    `${target}.jpg`,
    await image
      .clone()
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer(),
  );
  return { webp: `${basePath}.webp`, jpg: `${basePath}.jpg` };
}

/** Gerenderte Dateien entfernen (fehlende überspringen) */
export async function removeRendered(root: string, files: string[]): Promise<void> {
  await Promise.all(
    files.map((f) => {
      const target = resolveInside(root, f);
      return target ? rm(target, { force: true }) : Promise.resolve();
    }),
  );
}
