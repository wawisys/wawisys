import type { Metadata } from "next";
import { listWebhookEndpoints, WEBHOOK_EVENTS, withTenant } from "@wawisys/db";
import { Badge, Button, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { deleteWebhookAction, pingWebhookAction, toggleWebhookAction } from "./actions";
import { CreateWebhookForm } from "./create-form";
import { PlanNotice } from "@/components/plan-notice";
import { limitsOf } from "@/lib/plan";

export const metadata: Metadata = { title: "Webhooks" };

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "short" });

export default async function WebhooksPage() {
  const context = await requirePermission("apikeys:write");
  const { tenant } = context;
  const { limits } = await limitsOf(tenant.tenantId);
  const endpoints = await withTenant(db, tenant.tenantId, (tx) => listWebhookEndpoints(tx));
  return (
    <>
      <PageHeader title="Webhooks" />
      <div className="space-y-6">
        {limits.api ? null : (
          <PlanNotice canChange={allowed(context, "billing:write")}>
            Webhooks gibt es ab dem Tarif Shop. Eingerichtete Ziele bekommen bis dahin keine
            Meldungen.
          </PlanNotice>
        )}
        <p className="text-sm text-muted">
          Bei Änderungen an Artikeln, Bestand, Kunden, Bestellungen oder Abos schickt wawisys eine
          signierte Meldung an deine Adresse. Schlägt die Zustellung fehl, versuchen wir es nach 1
          Min., 5 Min., 30 Min., 2 Std. und 12 Std. erneut. Signatur: Header{" "}
          <span className="font-mono">X-Wawisys-Signature</span> (HMAC-SHA256), Details in der{" "}
          <a href="/api/v1/openapi.json" className="text-brand underline-offset-4 hover:underline">
            API-Beschreibung
          </a>
          .
        </p>
        <Card>
          <CreateWebhookForm events={Object.entries(WEBHOOK_EVENTS)} />
        </Card>
        {endpoints.length > 0 ? (
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {endpoints.map((e) => (
                <li key={e.id} className="space-y-2 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 truncate font-mono text-sm">{e.url}</p>
                    {e.active ? <Badge tone="brand">aktiv</Badge> : <Badge>pausiert</Badge>}
                  </div>
                  <p className="text-xs text-muted">
                    {e.events.join(", ")}
                    {e.lastAttemptAt
                      ? ` · zuletzt ${dateFormat.format(e.lastAttemptAt)}: ${e.lastStatus}`
                      : " · noch nichts gesendet"}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <form action={pingWebhookAction}>
                      <input type="hidden" name="id" value={e.id} />
                      <Button type="submit" variant="primary" className="min-h-9">
                        Testmeldung senden
                      </Button>
                    </form>
                    <form action={toggleWebhookAction}>
                      <input type="hidden" name="id" value={e.id} />
                      <input type="hidden" name="active" value={String(!e.active)} />
                      <Button
                        type="submit"
                        variant={e.active ? "secondary" : "primary"}
                        className="min-h-9"
                      >
                        {e.active ? "Pausieren" : "Fortsetzen"}
                      </Button>
                    </form>
                    <form action={deleteWebhookAction}>
                      <input type="hidden" name="id" value={e.id} />
                      <ConfirmButton
                        variant="ghost"
                        className="min-h-9 text-danger"
                        question={`Ziel ${e.url} löschen?`}
                      >
                        Löschen
                      </ConfirmButton>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
