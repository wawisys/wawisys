import { createConsentLogHandler, createMemoryRateLimiter } from "@wawisys/consent/server";
import { insertConsentLog, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getFront } from "@/lib/front";

/*
 * Protokoll der Cookie-Einwilligungen (App „Cookie-Banner“): Der Banner meldet jede Entscheidung
 * hierher – zufällige Kennung, Auswahl, gekürzte IP aus X-Real-IP, Hash des User-Agents. Ohne
 * installierte App gibt es nichts zu protokollieren (404).
 */
const limit = createMemoryRateLimiter(30, 60_000);

export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const front = await getFront((await params).key);
  const config = front?.consent;
  if (!front || !config) return new Response(null, { status: 404 });
  const tenantId = front.shop.tenantId;
  const handler = createConsentLogHandler({
    resolveTenantId: () => tenantId,
    loadConfig: async () => config,
    insertLog: (t, row) => withTenant(db, t, (tx) => insertConsentLog(tx, row)),
    // Eigener Zweck, gleicher geheimer Schlüssel wie für die Zahlungsdaten
    hashSecret: `consent:${env.PAYMENT_SECRET}`,
    rateLimit: limit,
  });
  return handler(request);
}
