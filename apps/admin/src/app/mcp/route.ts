import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { takeToken } from "@wawisys/db";
import { authenticateMcp } from "@/lib/mcp/authenticate";
import { createMcpServer } from "@/lib/mcp/server";
import { PROTECTED_RESOURCE_METADATA_URL } from "@/lib/oauth";
import { CLAUDE_PLAN_MESSAGE, limitsOf } from "@/lib/plan";

/*
 * MCP-Endpunkt app.wawisys.com/mcp (ENTSCHEIDUNGEN.md, Punkt 26): Streamable HTTP, zustandslos,
 * JSON-Antworten. Zugang per Bearer: API-Schlüssel (wws_…) oder OAuth-Token des
 * claude.ai-Connectors. Jede Anfrage bekommt einen eigenen Server für den Tenant des Tokens.
 */

export const dynamic = "force-dynamic";

const MAX_BYTES = 1_000_000;
const MAX_BATCH = 20;

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

function unauthorized(): Response {
  return json(
    401,
    { error: { code: "unauthorized", message: "API-Schlüssel (wws_…) oder Anmeldung nötig." } },
    // RFC 9728: So finden OAuth-Clients (claude.ai) den Weg zur Anmeldung
    {
      "WWW-Authenticate": `Bearer realm="wawisys", resource_metadata="${PROTECTED_RESOURCE_METADATA_URL}"`,
    },
  );
}

/** Claude und API-Schlüssel gibt es ab dem Tarif Shop (T2) – 403 statt 401, sonst meldet claude.ai neu an */
async function planBlocked(tenantId: string): Promise<Response | null> {
  const { limits } = await limitsOf(tenantId);
  if (limits.claude && limits.api) return null;
  return json(403, { error: { code: "plan_required", message: CLAUDE_PLAN_MESSAGE } });
}

export async function POST(request: Request) {
  const actor = await authenticateMcp(request);
  if (!actor) return unauthorized();
  const blocked = await planBlocked(actor.tenantId);
  if (blocked) return blocked;
  const raw = await request.text();
  if (raw.length > MAX_BYTES)
    return json(413, { error: { code: "too_large", message: "Anfrage zu groß." } });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  // Ein Teil des Limits je JSON-RPC-Nachricht, damit ein Batch es nicht umgeht
  const cost = Array.isArray(body) ? Math.max(body.length, 1) : 1;
  if (cost > MAX_BATCH)
    return json(413, { error: { code: "batch_too_large", message: "Zu viele Nachrichten." } });
  for (let i = 0; i < cost; i++) {
    const allowed = takeToken(actor.tokenId);
    if (allowed !== true) {
      return json(
        429,
        { error: { code: "rate_limited", message: "Zu viele Anfragen." } },
        { "Retry-After": String(allowed) },
      );
    }
  }
  const server = createMcpServer(actor);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request, { parsedBody: body });
  } finally {
    void server.close();
  }
}

/** Zustandslos: kein SSE-Strom, keine Sitzungen */
async function notAllowed(request: Request): Promise<Response> {
  if (!(await authenticateMcp(request))) return unauthorized();
  return new Response(null, {
    status: 405,
    headers: { Allow: "POST", "Cache-Control": "no-store" },
  });
}

export const GET = notAllowed;
export const DELETE = notAllowed;
