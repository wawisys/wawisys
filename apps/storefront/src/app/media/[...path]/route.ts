import path from "node:path";
import { mediaResponse, storedJpeg } from "@wawisys/media";
import { env } from "@/lib/env";

const ROOT = path.resolve(env.STORAGE_DIR);

/**
 * Produktbilder und Logos aus dem gemeinsamen Speicher – unter der Domain des Shops, damit Bilder
 * ohne fremde Hosts auskommen (Suchmaschinen, CSP). Liegt außerhalb des Host-Routings (proxy.ts).
 * Produktbilder gibt es zusätzlich als JPG (aus dem WebP, beim ersten Abruf) – für Marktplätze wie
 * OTTO, die kein WebP nehmen.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const segments = (await params).path;
  const response = await mediaResponse(ROOT, segments);
  if (response.status !== 404 || !segments.at(-1)?.endsWith(".jpg")) return response;
  const jpeg = await storedJpeg(ROOT, segments.join("/"));
  if (!jpeg) return response;
  return new Response(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
