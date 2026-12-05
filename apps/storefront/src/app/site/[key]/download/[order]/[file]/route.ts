import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { downloadAccess, verifyDownload, withTenant } from "@wawisys/db";
import { resolveInside } from "@wawisys/media/read";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getFront } from "@/lib/front";

const ROOT = path.resolve(env.STORAGE_DIR);
const UUID = /^[0-9a-f-]{36}$/;

/**
 * Download einer gekauften Datei (S8 Schritt 3). Der Link ist signiert und 24 Stunden gültig;
 * ob die Bestellung die Datei (noch) freischaltet, wird bei jedem Aufruf neu geprüft.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string; order: string; file: string }> },
) {
  const { key, order, file } = await params;
  const query = new URL(request.url).searchParams;
  const expires = Number(query.get("bis"));
  const sig = query.get("sig") ?? "";
  const front = await getFront(key);
  if (
    !front ||
    !UUID.test(order) ||
    !UUID.test(file) ||
    !verifyDownload(env.PAYMENT_SECRET, order, file, expires, sig)
  ) {
    return gone();
  }
  const access = await withTenant(db, front.shop.tenantId, (tx) => downloadAccess(tx, order, file));
  const target = access ? resolveInside(ROOT, access.path) : null;
  const size = target
    ? await stat(target).then(
        (s) => s.size,
        () => null,
      )
    : null;
  if (!access || !target || size === null) return gone();
  const stream = Readable.toWeb(createReadStream(target)) as ReadableStream<Uint8Array>;
  return new Response(stream, {
    headers: {
      // Immer als Anhang – nie im Shop-Origin anzeigen (kein HTML/SVG aus Händlerdateien)
      "Content-Type": "application/octet-stream",
      "Content-Length": String(size),
      "Content-Disposition": `attachment; filename="${asciiName(access.fileName)}"; filename*=UTF-8''${encodeURIComponent(access.fileName)}`,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
}

function gone() {
  return new Response(
    "Dieser Download-Link ist abgelaufen oder ungültig. Einen neuen findest du auf deiner Bestellseite oder unter „Mein Abo“.",
    {
      status: 410,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    },
  );
}

/** Ersatzname für alte Browser: nur druckbares ASCII ohne Anführungszeichen */
function asciiName(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[^\x20-\x7e]/g, "")
      .replace(/["\\]/g, "") || "download"
  );
}
