import { ConsentLogBodySchema, type ConsentConfig } from "../schema";
import type { NewConsentLogRow } from "./types";
import {
  anonymizeIp,
  clientIpFromHeaders,
  createMemoryRateLimiter,
  hashUserAgent,
} from "./privacy";

export interface ConsentLogHandlerOptions {
  /** Mandant aus Host/Subdomain/Header ermitteln. null → 404. */
  resolveTenantId: (req: Request) => Promise<string | null> | string | null;
  /** Konfiguration des Mandanten laden (für Version, Kategorien, Log an/aus). */
  loadConfig: (tenantId: string) => Promise<ConsentConfig>;
  /** Zeile speichern – innerhalb des RLS-Kontexts des Mandanten. */
  insertLog: (tenantId: string, row: NewConsentLogRow) => Promise<void>;
  /** Geheimnis für den User-Agent-Hash (z. B. process.env.CONSENT_HASH_SECRET). */
  hashSecret: string;
  rateLimit?: (key: string) => boolean;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/**
 * Next.js Route Handler für POST /api/consent.
 *
 *   export const POST = createConsentLogHandler({ ... });
 */
export function createConsentLogHandler(opts: ConsentLogHandlerOptions) {
  const limit = opts.rateLimit ?? createMemoryRateLimiter();

  return async function POST(req: Request): Promise<Response> {
    const tenantId = await opts.resolveTenantId(req);
    if (!tenantId) return json(404, { ok: false });

    const ipAnon = anonymizeIp(clientIpFromHeaders(req.headers));
    if (!limit(`${tenantId}:${ipAnon}`)) return json(429, { ok: false });

    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > 4096) return json(413, { ok: false });

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return json(400, { ok: false });
    }
    const parsed = ConsentLogBodySchema.safeParse(raw);
    if (!parsed.success) return json(400, { ok: false });

    const cfg = await opts.loadConfig(tenantId);
    if (!cfg.enabled || !cfg.general.logEnabled) return json(200, { ok: true, logged: false });

    // Nur bekannte Kategorien speichern; notwendige immer true.
    const categories: Record<string, boolean> = {};
    for (const c of cfg.categories) {
      categories[c.key] = c.required || !!parsed.data.c[c.key];
    }

    await opts.insertLog(tenantId, {
      tenantId,
      consentId: parsed.data.id.toLowerCase(),
      version: cfg.general.version,
      method: parsed.data.method,
      categories,
      ipAnon,
      uaHash: hashUserAgent(req.headers.get("user-agent"), opts.hashSecret),
      path: (parsed.data.path ?? "").slice(0, 255),
    });

    return json(201, { ok: true, logged: true });
  };
}
