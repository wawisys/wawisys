import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Permission } from "@wawisys/db";
import { DESIGN_GUIDE, DESIGN_GUIDE_URI } from "./design-guide";
import { DESIGN_TOOLS } from "./design-tools";
import { GROUP_TOOLS } from "./group-tools";
import { SEO_TOOLS } from "./seo-tools";
import {
  failure,
  success,
  ToolError,
  TOOLS as BASE_TOOLS,
  type McpActor,
  type ToolResult,
} from "./tools";

const TOOLS = { ...BASE_TOOLS, ...DESIGN_TOOLS, ...SEO_TOOLS, ...GROUP_TOOLS };
type ToolName = keyof typeof TOOLS;

/*
 * MCP-Server von wawisys (ENTSCHEIDUNGEN.md, Punkt 26). Zustandslos: ein Server je Anfrage,
 * gebunden an den Tenant und die Rechte des Tokens. Protokolliert wird je Werkzeug nur Name,
 * Tenant, Token-Kennung, Erfolg und Dauer – nie Inhalte, Artikel- oder Kundendaten.
 */

const INSTRUCTIONS =
  "wawisys ist eine Warenwirtschaft mit Online-Shop. Diese Verbindung gehört zu genau einer Firma. " +
  "Preise sind brutto in Cent (zusätzlich lesbar als text). Lesend: wawisys_search_products, " +
  "wawisys_low_stock, wawisys_remnant_candidates, wawisys_list_orders, wawisys_sales_report, wawisys_list_subscriptions, " +
  "wawisys_subscription_report, wawisys_list_reviews, wawisys_list_questions, wawisys_list_categories, " +
  "wawisys_list_customer_groups (Kundengruppen mit Händlerpreisen, vertraulich), " +
  "wawisys_import (action status, " +
  "mit Stand des Umzugs-Assistenten). " +
  "Schreibend – vorher mit der Person abstimmen: wawisys_upsert_product (per SKU), " +
  "wawisys_update_category (Name, Einleitung und Text der Kategorieseite, Text vorher zeigen), " +
  "wawisys_adjust_stock, wawisys_update_order (bezahlt/versendet/Teillieferung), wawisys_update_subscription " +
  "(pausieren, fortsetzen, überspringen, kündigen), wawisys_reply_review (öffentliche Antwort " +
  "auf eine Bewertung, Text vorher zeigen), wawisys_answer_question (Antwort auf eine " +
  "Kundenfrage, Text vorher zeigen), wawisys_save_customer_group, wawisys_set_group_prices und " +
  "wawisys_assign_customer_group (Händlerpreise und wer sie bekommt), wawisys_import (dryrun/import, " +
  "content_dryrun/content_import für Seiten und Blog). " +
  "Stornos und Erstattungen gehen nur im Admin. " +
  "Shop gestalten: wawisys_design_read, wawisys_design_images, wawisys_design_draft (nur Entwurf), " +
  "wawisys_page_draft (Seiten aus Abschnitten, Landingpages; nur Entwurf), " +
  `wawisys_design_preview; erst den Leitfaden ${DESIGN_GUIDE_URI} lesen. Veröffentlichen ` +
  "kann nur die Person im Admin. SEO und GEO: wawisys_seo_read (Titel, Beschreibung, " +
  "Hauptkeyword, häufige Fragen und Befunde je Seite), wawisys_seo_update (wirkt sofort – " +
  "vorher abstimmen). Antworte in der Sprache der Person.";

async function run(name: ToolName, args: unknown, actor: McpActor): Promise<ToolResult> {
  const started = Date.now();
  const tool = TOOLS[name] as {
    permission: Permission | readonly Permission[];
    run: (a: McpActor, x: unknown) => Promise<Record<string, unknown>>;
  };
  let result: ToolResult;
  const wanted = typeof tool.permission === "string" ? [tool.permission] : tool.permission;
  if (!wanted.some((p) => actor.permissions.includes(p))) {
    result = failure(`Diesem Zugang fehlt die Berechtigung „${wanted.join("“ oder „")}“.`);
  } else {
    try {
      result = success(await tool.run(actor, args));
    } catch (error) {
      if (error instanceof ToolError) result = failure(error.message);
      else {
        console.error("[mcp] Werkzeug fehlgeschlagen", {
          tool: name,
          error: error instanceof Error ? error.name : "unknown",
        });
        result = failure("Interner Fehler. Bitte später erneut versuchen.");
      }
    }
  }
  console.log(
    `[mcp] ${JSON.stringify({ tool: name, tenant: actor.tenantId, token: actor.tokenId, ok: !result.isError, ms: Date.now() - started })}`,
  );
  return result;
}

export function createMcpServer(actor: McpActor): McpServer {
  const server = new McpServer(
    { name: "wawisys", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );
  for (const name of Object.keys(TOOLS) as ToolName[]) {
    const tool = TOOLS[name];
    server.registerTool(
      name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        annotations: {
          title: tool.title,
          readOnlyHint: tool.readOnly,
          destructiveHint: false,
          idempotentHint: tool.readOnly,
          openWorldHint: false,
        },
      },
      ((args: unknown) => run(name, args, actor)) as never,
    );
  }
  server.registerResource(
    "design-leitfaden",
    DESIGN_GUIDE_URI,
    {
      title: "Leitfaden: Shop gestalten",
      description: "Wie Claude den Shop-Entwurf gestaltet: Ablauf, Farben, Branchen, Texte.",
      mimeType: "text/markdown",
    },
    (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: DESIGN_GUIDE }] }),
  );
  return server;
}
