import type { Metadata } from "next";
import { API_SCOPES, desc, listOAuthConnections, schema, withTenant } from "@wawisys/db";
import { Badge, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { revokeApiKey, revokeConnectionAction } from "./actions";
import { CreateKeyForm } from "./create-key-form";
import { PlanNotice } from "@/components/plan-notice";
import { limitsOf } from "@/lib/plan";

export const metadata: Metadata = { title: "API-Schlüssel" };

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

export default async function ApiKeysPage() {
  const context = await requirePermission("apikeys:write");
  const { tenant } = context;
  const { limits } = await limitsOf(tenant.tenantId);
  const connections = await withTenant(db, tenant.tenantId, (tx) => listOAuthConnections(tx));
  const keys = await withTenant(db, tenant.tenantId, (tx) =>
    tx.select().from(schema.apiKeys).orderBy(desc(schema.apiKeys.createdAt)),
  );

  const mcpUrl = new URL("/mcp", env.APP_URL).toString();

  return (
    <>
      <PageHeader title="API-Schlüssel" />
      <div className="space-y-6">
        {limits.api ? null : (
          <PlanNotice canChange={allowed(context, "billing:write")}>
            REST-API, API-Schlüssel und die Claude-Anbindung gibt es ab dem Tarif Shop. Vorhandene
            Schlüssel und Verbindungen ruhen bis dahin.
          </PlanNotice>
        )}
        <p className="text-sm text-muted">
          Für Importer, eigene Skripte und Integrationen. Jeder Schlüssel sieht nur die Daten dieser
          Firma und nur das, was seine Berechtigungen erlauben. Die Schnittstelle ist in der{" "}
          <a href="/api/v1/openapi.json" className="text-brand underline-offset-4 hover:underline">
            API-Beschreibung (OpenAPI)
          </a>{" "}
          dokumentiert, Aufrufe gehen an <span className="font-mono">/api/v1</span>.
        </p>
        <Card>
          <CreateKeyForm scopes={Object.entries(API_SCOPES)} mcpUrl={mcpUrl} />
        </Card>
        <Card className="space-y-2">
          <h2 className="font-medium">Mit Claude verbinden</h2>
          <p className="text-sm text-muted">
            wawisys lässt sich aus Claude bedienen – z. B. „Welche Artikel laufen diese Woche leer?“
            oder „Schreib Beschreibungen für alle Artikel ohne Text“. Claude sieht nur, was die
            Berechtigungen des Schlüssels erlauben, und fragt vor Änderungen nach. Adresse des
            MCP-Servers: <span className="font-mono">{mcpUrl}</span>
          </p>
          <p className="text-sm text-muted">
            <strong>claude.ai:</strong> Einstellungen → Konnektoren → Benutzerdefinierten Konnektor
            hinzufügen, Adresse oben eintragen, dann mit deinem wawisys-Konto anmelden und die Firma
            wählen. <strong>Claude Code:</strong> Schlüssel anlegen und den angezeigten Befehl im
            Terminal ausführen.
          </p>
          {connections.length > 0 ? (
            <ul className="divide-y divide-border border-t border-border pt-2">
              {connections.map((c) => (
                <li
                  key={`${c.clientId}-${c.userId}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <span>
                    <span className="font-medium">{c.name ?? "Anwendung"}</span>
                    <span className="text-muted"> · verbunden von {c.userEmail}</span>
                  </span>
                  <form action={revokeConnectionAction}>
                    <input type="hidden" name="clientId" value={c.clientId} />
                    <input type="hidden" name="userId" value={c.userId} />
                    <ConfirmButton
                      variant="secondary"
                      question="Verbindung trennen? Claude muss sich danach neu anmelden."
                    >
                      Trennen
                    </ConfirmButton>
                  </form>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
        {keys.length > 0 ? (
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {keys.map((key) => (
                <li key={key.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {key.name}
                      {key.revokedAt ? (
                        <Badge tone="danger" className="ml-2">
                          widerrufen
                        </Badge>
                      ) : null}
                    </p>
                    <p className="font-mono text-xs text-muted">{key.prefix}…</p>
                    <p className="text-xs text-muted">
                      {key.scopes.join(", ")} · erstellt {dateFormat.format(key.createdAt)}
                      {key.lastUsedAt ? ` · zuletzt ${dateFormat.format(key.lastUsedAt)}` : ""}
                    </p>
                  </div>
                  {key.revokedAt ? null : (
                    <form action={revokeApiKey}>
                      <input type="hidden" name="id" value={key.id} />
                      <button
                        type="submit"
                        className="min-h-11 px-3 text-sm font-medium text-danger"
                      >
                        Widerrufen
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
