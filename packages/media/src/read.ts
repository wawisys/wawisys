import { readFile } from "node:fs/promises";
import { mimeFor, resolveInside } from "./paths.js";

/**
 * Liest eine gespeicherte Bilddatei; null, wenn es sie nicht gibt, der Pfad aus dem Speicher
 * hinausführt oder der Typ kein erlaubtes Bildformat ist (kein SVG, also kein Skript).
 * Ohne sharp – die Storefront braucht nur diesen Teil.
 */
export async function readStored(
  root: string,
  relative: string,
): Promise<{ body: Buffer; mime: string } | null> {
  const target = resolveInside(root, relative);
  const mime = target ? mimeFor(target) : null;
  if (!target || !mime) return null;
  try {
    return { body: await readFile(target), mime };
  } catch {
    return null;
  }
}

/** Antwort für /media/…: Dateinamen tragen einen Zufallsanteil, daher lange cachebar. */
export async function mediaResponse(root: string, segments: string[]): Promise<Response> {
  const file = await readStored(root, segments.join("/"));
  if (!file) return new Response("Nicht gefunden", { status: 404 });
  return new Response(new Uint8Array(file.body), {
    headers: {
      "Content-Type": file.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
export { resolveInside } from "./paths.js";
