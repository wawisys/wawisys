import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { accessOf, findApp, statusOf } from "@wawisys/apps";
import { AppDetail } from "@wawisys/apps/detail";
import { listAppWaitlist, PERMISSIONS, withTenant } from "@wawisys/db";
import { appHistory, tenantApps } from "@/lib/apps";
import { db } from "@/lib/db";
import { allowed, requireTenant } from "@/lib/session";
import { AppActions, type ActionApp } from "../app-actions";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const app = findApp((await params).slug);
  return { title: app ? app.name : "App" };
}

const TIME = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

export default async function AppPage({ params }: Props) {
  const context = await requireTenant();
  const { session, tenant } = context;
  const app = findApp((await params).slug);
  if (!app) notFound();

  const [{ installed, connected }, history, waitlist] = await Promise.all([
    tenantApps(tenant.tenantId),
    appHistory(tenant.tenantId, app.id),
    withTenant(db, tenant.tenantId, (tx) => listAppWaitlist(tx, session.user.id)),
  ]);
  const status = statusOf(app, new Set(installed));
  const canManage = allowed(context, "apps:write");

  const actionApp: ActionApp = {
    id: app.id,
    name: app.name,
    kuerzel: app.kuerzel,
    ton: app.ton,
    ziel: app.ziel,
    permissions: app.berechtigungen.map((scope) => ({
      scope,
      label: PERMISSIONS[scope],
      access: accessOf(scope),
    })),
  };
  const mode =
    status === "installed"
      ? {
          kind: "installed" as const,
          canUninstall: canManage,
          connectedVia: connected.includes(app.id)
            ? app.id === "claude"
              ? "Einstellungen → API-Schlüssel"
              : "Einstellungen → Umzug"
            : undefined,
        }
      : status === "builtin"
        ? { kind: "builtin" as const }
        : status === "soon"
          ? { kind: "soon" as const, notified: waitlist.includes(app.id) }
          : { kind: "install" as const, canInstall: canManage };

  return (
    <AppDetail
      app={app}
      status={status}
      actions={<AppActions app={actionApp} mode={mode} tenantName={tenant.name} />}
      stickyActions={<AppActions app={actionApp} mode={mode} tenantName={tenant.name} compact />}
      aside={
        history.length > 0 ? (
          <section className="rounded-card border border-border bg-surface p-4 text-sm">
            <h2 className="mb-2 font-semibold">Verlauf</h2>
            <ul className="space-y-1.5">
              {history.map((event) => (
                <li key={`${event.action}-${event.at.toISOString()}`}>
                  <span className="text-muted">{TIME.format(event.at)}</span> ·{" "}
                  {event.action === "installed" ? "installiert" : "entfernt"}
                  {event.by ? ` von ${event.by}` : ""}
                </li>
              ))}
            </ul>
          </section>
        ) : null
      }
    />
  );
}
