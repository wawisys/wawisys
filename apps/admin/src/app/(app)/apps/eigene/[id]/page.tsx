import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  APP_SCOPES,
  customAppConnections,
  getCustomApp,
  WEBHOOK_EVENTS,
  withTenant,
} from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { DEVELOPER_DOCS, installUrl } from "@/lib/custom-apps";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";
import { deleteCustomAppAction } from "../actions";
import { CustomAppForm, RotateSecretForm } from "../forms";

export const metadata: Metadata = { title: "Eigene App" };

const code = "block break-all rounded-control bg-surface-2 p-3 font-mono text-xs";

export default async function CustomAppPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("apikeys:write");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const app = await getCustomApp(tx, id.data);
    return app
      ? { app, firms: (await customAppConnections(tx)).filter((c) => c.appId === app.id) }
      : null;
  });
  if (!data) notFound();
  const { app, firms } = data;
  return (
    <>
      <PageHeader title={app.name} />
      <div className="space-y-6">
        <Card className="space-y-3">
          <h2 className="font-medium">Installationslink</h2>
          <p className="text-sm text-muted">
            Schick diesen Link deinem Kunden. Inhaber oder Verwaltung sehen dort die Rechte und
            stimmen zu. Die erste fremde Firma, die zustimmt, bindet die App an sich – danach kann
            sie keine andere mehr verbinden.
          </p>
          <code className={code} data-testid="install-url">
            {installUrl(env.APP_URL, app.clientId)}
          </code>
          {firms.length > 0 ? (
            <ul className="space-y-1 text-sm">
              {firms.map((f) => (
                <li key={f.company}>
                  <strong>{f.company}</strong>{" "}
                  <span className="text-muted">
                    {f.connected ? "· verbunden" : "· zugestimmt, Zugang noch nicht abgeholt"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm">Noch mit keiner Firma verbunden.</p>
          )}
        </Card>
        <Card className="space-y-3">
          <h2 className="font-medium">Zugangsdaten der App</h2>
          <p className="text-sm text-muted">Client-ID</p>
          <code className={code}>{app.clientId}</code>
          <p className="text-sm text-muted">
            Das Client-Geheimnis zeigen wir nur beim Erzeugen. Bestehende Verbindungen laufen mit
            einem neuen Geheimnis weiter.{" "}
            <a
              href={DEVELOPER_DOCS}
              target="_blank"
              rel="noreferrer noopener"
              className="underline"
            >
              Anleitung für Entwickler
            </a>
          </p>
          <RotateSecretForm id={app.id} />
        </Card>
        <Card className="space-y-4">
          <h2 className="font-medium">Angaben</h2>
          <CustomAppForm
            app={{
              id: app.id,
              name: app.name,
              redirectUrl: app.redirectUrl,
              privacyUrl: app.privacyUrl,
              scopes: app.scopes,
              webhookUrl: app.webhookUrl,
              webhookEvents: app.webhookEvents,
              pageUrl: app.pageUrl,
              blockUrl: app.blockUrl,
            }}
            scopes={Object.entries(APP_SCOPES)}
            events={Object.entries(WEBHOOK_EVENTS)}
          />
        </Card>
        <Card className="space-y-3">
          <h2 className="font-medium">App löschen</h2>
          <p className="text-sm text-muted">
            Der Zugang endet sofort, auch bei der verbundenen Firma.
          </p>
          <form action={deleteCustomAppAction}>
            <input type="hidden" name="id" value={app.id} />
            <ConfirmButton
              variant="danger"
              question={`App „${app.name}“ löschen? Der Zugang endet sofort, auch bei der verbundenen Firma.`}
            >
              App löschen
            </ConfirmButton>
          </form>
        </Card>
      </div>
    </>
  );
}
