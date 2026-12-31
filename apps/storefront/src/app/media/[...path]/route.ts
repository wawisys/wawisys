import path from "node:path";
import { mediaResponse, posterResponse, storedJpeg, videoResponse } from "@wawisys/media";
import { env } from "@/lib/env";

const ROOT = path.resolve(env.STORAGE_DIR);

/**
 * Produktbilder und Logos aus dem gemeinsamen Speicher – unter der Domain des Shops, damit Bilder
 * ohne fremde Hosts auskommen (Suchmaschinen, CSP). Liegt außerhalb des Host-Routings (proxy.ts).
 * Produktbilder gibt es zusätzlich als JPG (aus dem WebP, beim ersten Abruf) – für Marktplätze wie
 * OTTO, die kein WebP nehmen. Videos der Artikelgalerie kommen mit Range, ihre Vorschaubilder
 * (YouTube/Vimeo, vom Server geholt) unter _video/ (Sprint Q10).
 */
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const segments = (await params).path;
  if (segments[0] === "_video") return posterResponse(ROOT, segments);
  const video = await videoResponse(ROOT, segments, request);
  if (video) return video;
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
