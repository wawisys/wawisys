import { createReadStream } from "node:fs";
import { mkdir, open, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { resolveInside } from "./paths.js";

/*
 * Videos der Artikelgalerie (Sprint Q10).
 *
 * - Eigene Dateien (MP4/WebM) liefert /media mit Range-Anfragen aus – Safari auf dem iPhone spielt
 *   Videos nur so ab, und große Dateien gehen nicht erst ganz in den Speicher.
 * - Vorschaubilder für YouTube und Vimeo holt der Server einmal und legt sie im Speicher ab
 *   (/media/_video/<anbieter>/<id>). So lädt der Besucher bis zum Tipp nichts von Google oder Vimeo.
 */

export const VIDEO_MIME = { mp4: "video/mp4", webm: "video/webm" } as const;
export type VideoExt = keyof typeof VIDEO_MIME;

export function videoMimeFor(file: string): string | null {
  const ext = path.extname(file).slice(1);
  return VIDEO_MIME[ext as VideoExt] ?? null;
}

/** Erste Bytes prüfen: Ist das wirklich MP4 (…ftyp) bzw. WebM (EBML)? Gibt die Endung zurück. */
export async function sniffVideo(root: string, relative: string): Promise<VideoExt | null> {
  const target = resolveInside(root, relative);
  if (!target) return null;
  const handle = await open(target, "r");
  try {
    const head = Buffer.alloc(12);
    await handle.read(head, 0, 12, 0);
    if (head.toString("latin1", 4, 8) === "ftyp") return "mp4";
    if (head.readUInt32BE(0) === 0x1a45dfa3) return "webm";
    return null;
  } finally {
    await handle.close();
  }
}

/** Datei unter neuem Namen mit Endung ablegen (nach sniffVideo) */
export async function renameWithExt(
  root: string,
  relative: string,
  ext: VideoExt,
): Promise<string> {
  const next = `${relative}.${ext}`;
  const from = resolveInside(root, relative);
  const to = resolveInside(root, next);
  if (!from || !to) throw new Error("Ungültiger Speicherort");
  await rename(from, to);
  return next;
}

const VIDEO_HEADERS = {
  "Accept-Ranges": "bytes",
  "Cache-Control": "public, max-age=31536000, immutable",
  "Content-Security-Policy": "default-src 'none'",
  "X-Content-Type-Options": "nosniff",
};

/** Videodatei mit Range-Unterstützung; null, wenn der Pfad kein Video im Speicher ist. */
export async function videoResponse(
  root: string,
  segments: string[],
  request: Request,
): Promise<Response | null> {
  const relative = segments.join("/");
  const mime = videoMimeFor(relative);
  const target = mime ? resolveInside(root, relative) : null;
  if (!mime || !target) return null;
  let size: number;
  try {
    const info = await stat(target);
    if (!info.isFile()) return null;
    size = info.size;
  } catch {
    return null;
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!range || (range[1] === "" && range[2] === "")) {
    return new Response(stream(target, 0, size - 1), {
      headers: { ...VIDEO_HEADERS, "Content-Type": mime, "Content-Length": String(size) },
    });
  }
  // „bytes=-500“ = die letzten 500 Bytes
  let start = range[1] === "" ? Math.max(0, size - Number(range[2])) : Number(range[1]);
  let end = range[1] === "" || range[2] === "" ? size - 1 : Number(range[2]);
  end = Math.min(end, size - 1);
  if (start > end || start >= size) {
    return new Response(null, {
      status: 416,
      headers: { ...VIDEO_HEADERS, "Content-Range": `bytes */${size}` },
    });
  }
  start = Math.max(0, start);
  return new Response(stream(target, start, end), {
    status: 206,
    headers: {
      ...VIDEO_HEADERS,
      "Content-Type": mime,
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${size}`,
    },
  });
}

function stream(file: string, start: number, end: number): ReadableStream<Uint8Array> {
  return Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream<Uint8Array>;
}

// ---------------------------------------------------------------- Vorschaubilder

const POSTER_ID = { youtube: /^[A-Za-z0-9_-]{11}$/, vimeo: /^\d{5,12}$/ } as const;
export type PosterKind = keyof typeof POSTER_ID;
const POSTER_MAX_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT = 5000;
/** Fehlgeschlagene Abrufe eine Stunde lang nicht wiederholen */
const failed = new Map<string, number>();

function imageMime(body: Buffer): string | null {
  if (body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return "image/jpeg";
  if (body.toString("latin1", 0, 4) === "RIFF" && body.toString("latin1", 8, 12) === "WEBP")
    return "image/webp";
  if (body.readUInt32BE(0) === 0x89504e47) return "image/png";
  return null;
}

async function fetchBytes(url: string, fetcher: typeof fetch): Promise<Buffer | null> {
  const res = await fetcher(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
    redirect: "error",
    headers: { Accept: "image/jpeg,image/webp,image/png" },
  });
  if (!res.ok) return null;
  const body = Buffer.from(await res.arrayBuffer());
  return body.length > 0 && body.length <= POSTER_MAX_BYTES ? body : null;
}

/** Adresse des Vorschaubilds beim Anbieter – nur feste Hosts, die ID ist geprüft. */
async function posterSource(
  kind: PosterKind,
  id: string,
  fetcher: typeof fetch,
): Promise<string | null> {
  if (kind === "youtube") return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  const res = await fetcher(
    `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${id}`)}&width=960`,
    { signal: AbortSignal.timeout(FETCH_TIMEOUT), redirect: "error" },
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { thumbnail_url?: unknown };
  if (typeof data.thumbnail_url !== "string") return null;
  const url = new URL(data.thumbnail_url);
  return url.protocol === "https:" && url.hostname === "i.vimeocdn.com" ? url.href : null;
}

/**
 * Vorschaubild eines YouTube- oder Vimeo-Videos aus dem Speicher; beim ersten Mal vom Anbieter
 * geholt. null = ungültig oder nicht zu bekommen (der Shop zeigt dann eine neutrale Fläche).
 */
export async function videoPoster(
  root: string,
  kind: string,
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<{ body: Buffer; mime: string } | null> {
  if (!(kind in POSTER_ID) || !POSTER_ID[kind as PosterKind].test(id)) return null;
  const relative = `_video/${kind}/${id}`;
  const target = resolveInside(root, relative);
  if (!target) return null;
  try {
    const body = await readFile(target);
    const mime = imageMime(body);
    if (mime) return { body, mime };
  } catch {
    // Noch nicht im Speicher – gleich beim Anbieter holen
  }
  const key = `${kind}/${id}`;
  if ((failed.get(key) ?? 0) > Date.now()) return null;
  try {
    const source = await posterSource(kind as PosterKind, id, fetcher);
    const body = source ? await fetchBytes(source, fetcher) : null;
    const mime = body ? imageMime(body) : null;
    if (!body || !mime) throw new Error("kein Bild");
    await mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.${process.pid}.tmp`;
    await writeFile(tmp, body);
    await rename(tmp, target);
    return { body, mime };
  } catch {
    failed.set(key, Date.now() + 60 * 60_000);
    return null;
  }
}

/** Antwort für /media/_video/<anbieter>/<id> */
export async function posterResponse(
  root: string,
  segments: string[],
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const [, kind, id, ...rest] = segments;
  const poster =
    kind && id && rest.length === 0 ? await videoPoster(root, kind, id, fetcher) : null;
  if (!poster) return new Response("Nicht gefunden", { status: 404 });
  return new Response(new Uint8Array(poster.body), {
    headers: {
      "Content-Type": poster.mime,
      "Cache-Control": "public, max-age=604800",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
