import { ImportError, importDesign } from "@/lib/design-import-run";
import { env } from "@/lib/env";
import { limitsOf } from "@/lib/plan";
import { requirePermission } from "@/lib/session";
import { readThemeExport, ThemeExportError } from "@/lib/theme-export";

/*
 * Theme-Export hochladen (Phase U, U2): Shopify-Theme (ZIP), WordPress theme.json oder
 * Design-Tokens. PUT mit der Datei als Körper – Theme-ZIPs sind größer als die Grenze von
 * Server-Actions. Ergebnis ist ein Entwurf mit Bericht, wie beim Auslesen der Website.
 */

const MAX_BYTES = 30 * 1024 * 1024;
const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function PUT(request: Request) {
  const { session, tenant } = await requirePermission("shop:design");
  if (request.headers.get("origin") !== new URL(env.APP_URL).origin)
    return fail("Nicht erlaubt.", 403);
  if (!(await limitsOf(tenant.tenantId)).limits.design)
    return fail("Das bisherige Design übernehmen gibt es ab dem Tarif Shop.", 403);
  if (Number(request.headers.get("content-length")) > MAX_BYTES || !request.body)
    return fail("Die Datei darf höchstens 30 MB groß sein.", 413);

  // Einlesen mit Grenze – das ZIP-Verzeichnis steht am Ende, also ganz in den Speicher
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return fail("Die Datei darf höchstens 30 MB groß sein.", 413);
    }
    chunks.push(value);
  }
  if (size === 0) return fail("Bitte eine Datei wählen.");
  let fileName = "";
  try {
    fileName = decodeURIComponent(request.headers.get("x-file-name") ?? "").slice(0, 200);
  } catch {
    /* Name ist nur für den Bericht */
  }
  try {
    const design = readThemeExport(fileName, Buffer.concat(chunks));
    const { report } = await importDesign({
      tenantId: tenant.tenantId,
      source: design.source,
      tokens: design.tokens,
      theme: design.theme,
      notes: design.notes,
      by: { claude: false, name: session.user.name },
    });
    return Response.json({ report });
  } catch (error) {
    if (error instanceof ThemeExportError || error instanceof ImportError)
      return fail(error.message);
    throw error;
  }
}
