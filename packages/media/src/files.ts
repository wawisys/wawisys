import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { resolveInside } from "./paths.js";

/*
 * Dateien zum Herunterladen (S8 Schritt 3). Ohne Endung abgelegt – /media liefert nur Bilder und
 * Schriften mit bekannter Endung aus, diese Dateien also nie.
 */

export class FileTooLargeError extends Error {}

/**
 * Strom auf die Platte schreiben, höchstens `maxBytes`; gibt Pfad (relativ) und Größe zurück.
 * Zu groß oder abgebrochen: die halbe Datei wird gelöscht.
 */
export async function storeFile(
  root: string,
  dir: string,
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<{ path: string; size: number }> {
  const relative = path.posix.join(dir, randomBytes(16).toString("hex"));
  const target = resolveInside(root, relative);
  if (!target) throw new Error("Ungültiger Speicherort");
  await mkdir(path.dirname(target), { recursive: true });
  let size = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      if (size > maxBytes) done(new FileTooLargeError("Datei zu groß"));
      else done(null, chunk);
    },
  });
  try {
    await pipeline(
      Readable.fromWeb(body as Parameters<typeof Readable.fromWeb>[0]),
      limit,
      createWriteStream(target, { flags: "wx" }),
    );
  } catch (error) {
    await rm(target, { force: true });
    throw error;
  }
  return { path: relative, size };
}

/** Gespeicherte Datei entfernen (fehlt sie schon, ist das in Ordnung) */
export async function removeFile(root: string, relative: string): Promise<void> {
  const target = resolveInside(root, relative);
  if (target) await rm(target, { force: true });
}
