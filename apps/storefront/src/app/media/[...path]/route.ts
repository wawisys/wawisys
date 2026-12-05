import path from "node:path";
import { mediaResponse } from "@wawisys/media/read";
import { env } from "@/lib/env";

const ROOT = path.resolve(env.STORAGE_DIR);

/**
 * Produktbilder und Logos aus dem gemeinsamen Speicher – unter der Domain des Shops, damit Bilder
 * ohne fremde Hosts auskommen (Suchmaschinen, CSP). Liegt außerhalb des Host-Routings (proxy.ts).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  return mediaResponse(ROOT, (await params).path);
}
