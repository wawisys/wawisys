import { z } from "zod";
import { isProviderError, labelsPdf } from "@/lib/labels";
import { MAX_LABELS_PER_PDF } from "@/lib/sendcloud";
import { allowed, getTenantContext } from "@/lib/session";

/** Mehrere Etiketten in einem PDF zum Drucken (?l=<id>,<id>…) */
export async function GET(request: Request) {
  const context = await getTenantContext();
  if (!context) return new Response("Nicht angemeldet.", { status: 401 });
  if (!allowed(context, "orders:ship")) return new Response("Keine Berechtigung.", { status: 403 });
  const ids = z
    .array(z.uuid())
    .min(1)
    .max(MAX_LABELS_PER_PDF)
    .safeParse((new URL(request.url).searchParams.get("l") ?? "").split(",").filter(Boolean));
  if (!ids.success) return new Response("Ungültige Auswahl.", { status: 400 });
  try {
    const pdf = await labelsPdf(context.tenant.tenantId, ids.data);
    if (!pdf) return new Response("Keine Etiketten gefunden.", { status: 404 });
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="etiketten-${new Date().toISOString().slice(0, 10)}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (isProviderError(error)) return new Response(error.message, { status: 502 });
    throw error;
  }
}
