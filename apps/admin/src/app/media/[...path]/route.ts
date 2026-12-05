import { mediaResponse } from "@wawisys/media/read";
import { STORAGE_ROOT } from "@/lib/storage";

/** Öffentliche Uploads (Logos, Produktbilder). Nur Bildformate, kein SVG – siehe @wawisys/media. */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  return mediaResponse(STORAGE_ROOT, (await params).path);
}
