import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  API_SCOPES,
  can,
  findInstallableApp,
  listUserTenants,
  seesPersonalData,
  WEBHOOK_EVENTS,
  withTenant,
  type WebhookEvent,
} from "@wawisys/db";
import { Alert, Card } from "@wawisys/ui";
import { CONNECT_PATH, readConnectRequest } from "@/lib/custom-apps";
import { db } from "@/lib/db";
import { toQuery } from "@/lib/oauth";
import { getSession, requireSession } from "@/lib/session";
import { ConnectForm } from "./form";

export const metadata: Metadata = { title: "App verbinden" };

const host = (url: string) => new URL(url).host;

function Problem({ children }: { children: string }) {
  return (
    <Card className="space-y-4">
      <h1 className="text-xl font-semibold">App verbinden</h1>
      <Alert tone="danger">{children}</Alert>
    </Card>
  );
}

/**
 * Zustimmung zu einer eigenen App (Sprint F1): wer dahintersteht, was sie darf und wohin die Daten
 * gehen. wawisys prüft eigene Apps nicht – das steht hier deutlich.
 */
export default async function ConnectAppPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  if (!(await getSession()))
    redirect(`/login?weiter=${encodeURIComponent(`${CONNECT_PATH}?${toQuery(params)}`)}`);
  const session = await requireSession();
  const request = readConnectRequest(params);
  if (!request)
    return (
      <Problem>Dieser Link ist ungültig. Bitte den Entwickler der App um einen neuen.</Problem>
    );

  const tenants = (await listUserTenants(db, session.user.id)).filter(
    (t) => !t.blocked && can(t.role, "apps:write"),
  );
  if (tenants.length === 0)
    return (
      <Problem>
        Apps verbinden dürfen nur Inhaber und Verwaltung. Gib den Link an eine dieser Personen
        weiter.
      </Problem>
    );
  const found = await Promise.all(
    tenants.map(async (t) => ({
      id: t.tenantId,
      name: t.name,
      app: await withTenant(db, t.tenantId, (tx) => findInstallableApp(tx, request.client_id)),
    })),
  );
  const app = found.find((f) => f.app)?.app;
  if (!app) return <Problem>Diese App gibt es nicht mehr.</Problem>;
  if (request.redirect_uri && request.redirect_uri !== app.redirectUrl)
    return (
      <Problem>
        Die Weiterleitungs-Adresse passt nicht zur App. Bitte den Entwickler informieren.
      </Problem>
    );
  const choices = found.filter((f) => f.app?.available);
  if (choices.length === 0)
    return <Problem>Diese App ist schon mit einer anderen Firma verbunden.</Problem>;

  const events = app.webhookEvents.filter((e): e is WebhookEvent =>
    Object.hasOwn(WEBHOOK_EVENTS, e),
  );
  const personal = seesPersonalData(app.scopes);
  return (
    <Card className="space-y-4">
      <h1 className="text-xl font-semibold">App verbinden</h1>
      <p className="break-words">
        <strong>{app.name}</strong> von <strong>{app.developerName}</strong> möchte auf deine Firma
        zugreifen.
      </p>
      <Alert tone="info">
        wawisys hat diese App nicht geprüft. Verbinde sie nur, wenn du den Entwickler kennst und
        beauftragt hast.
      </Alert>
      <section className="space-y-2">
        <h2 className="text-sm font-medium">Die App darf</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {app.scopes.map((s) => (
            <li key={s}>{API_SCOPES[s]}</li>
          ))}
        </ul>
      </section>
      {events.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-medium">Die App wird benachrichtigt bei</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {events.map((e) => (
              <li key={e}>{WEBHOOK_EVENTS[e]}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="rounded-control border border-border p-3">
        <p className="text-sm text-muted">Der Zugang geht an</p>
        <p className="break-all font-mono text-base font-semibold">{host(app.redirectUrl)}</p>
        {app.webhookUrl && host(app.webhookUrl) !== host(app.redirectUrl) ? (
          <p className="mt-1 break-all text-sm text-muted">
            Meldungen gehen an <span className="font-mono">{host(app.webhookUrl)}</span>
          </p>
        ) : null}
      </div>
      {app.pageUrl ? (
        <p className="break-words text-sm">
          Die App bekommt eine eigene Seite in deiner Verwaltung, unter „Apps“. Der Inhalt kommt von{" "}
          <span className="font-mono">{host(app.pageUrl)}</span>.
        </p>
      ) : null}
      {app.blockUrl ? (
        <p className="break-words text-sm">
          Die App kann auf deinen Artikelseiten im Shop einen Block zeigen. Der Inhalt kommt von{" "}
          <span className="font-mono">{host(app.blockUrl)}</span>. Ob und wo er erscheint, wählst du
          danach unter „Apps“.
        </p>
      ) : null}
      {personal ? (
        <p className="text-sm text-muted">
          Die App sieht Daten deiner Kunden. Schließe dafür einen Vertrag zur Auftragsverarbeitung
          mit {app.developerName}.
        </p>
      ) : null}
      {app.privacyUrl ? (
        <p className="text-sm">
          <a
            href={app.privacyUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex min-h-11 items-center underline"
          >
            Datenschutzerklärung der App
          </a>
        </p>
      ) : null}
      <ConnectForm
        request={request}
        scopes={app.scopes}
        tenants={choices.map(({ id, name }) => ({ id, name }))}
      />
      <p className="text-xs text-muted">
        Entfernen kannst du die App jederzeit unter Einstellungen → Apps. {app.developerName} sieht
        den Namen der Firma, mit der die App verbunden ist.
      </p>
    </Card>
  );
}
