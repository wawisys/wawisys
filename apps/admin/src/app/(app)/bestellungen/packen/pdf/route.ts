import { z } from "zod";
import { MAX_PACKING_ORDERS } from "@wawisys/db";
import { packingPdf, pdfResponse } from "@/lib/packing";
import { allowed, getTenantContext } from "@/lib/session";

const query = z.object({
  art: z.enum(["packliste", "lieferscheine"], { error: "Unbekannte Art." }),
  ids: z
    .array(z.uuid({ error: "Ungültige Bestellung." }))
    .min(1, "Bitte mindestens eine Bestellung auswählen.")
    .max(MAX_PACKING_ORDERS, `Höchstens ${MAX_PACKING_ORDERS} Bestellungen auf einmal.`),
});

/** Packliste oder Lieferscheine zu den angehakten Bestellungen (?art=…&ids=…&ids=…) */
export async function GET(request: Request) {
  const context = await getTenantContext();
  if (!context) return new Response("Nicht angemeldet.", { status: 401 });
  if (!allowed(context, "orders:ship")) return new Response("Keine Berechtigung.", { status: 403 });
  const params = new URL(request.url).searchParams;
  const parsed = query.safeParse({ art: params.get("art"), ids: params.getAll("ids") });
  if (!parsed.success)
    return new Response(parsed.error.issues[0]?.message ?? "Ungültige Auswahl.", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  const { art, ids } = parsed.data;
  const result = await packingPdf(context.tenant.tenantId, context.tenant.name, ids, art);
  if (!result)
    return new Response("Keine dieser Bestellungen ist zu packen.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  const date = new Date().toISOString().slice(0, 10);
  return pdfResponse(
    result.pdf,
    `${art === "packliste" ? "Packliste" : "Lieferscheine"}-${date}.pdf`,
  );
}
