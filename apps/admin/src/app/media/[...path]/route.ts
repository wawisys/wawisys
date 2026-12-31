import { mediaResponse } from "@wawisys/media/read";
import { posterResponse, videoResponse } from "@wawisys/media/video";
import { STORAGE_ROOT } from "@/lib/storage";

/**
 * Öffentliche Uploads (Logos, Produktbilder). Nur Bildformate, kein SVG – siehe @wawisys/media.
 * Dazu Videos der Artikelgalerie (mit Range) und ihre Vorschaubilder unter _video/ (Sprint Q10).
 */
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const segments = (await params).path;
  if (segments[0] === "_video") return posterResponse(STORAGE_ROOT, segments);
  return (
    (await videoResponse(STORAGE_ROOT, segments, request)) ?? mediaResponse(STORAGE_ROOT, segments)
  );
}
