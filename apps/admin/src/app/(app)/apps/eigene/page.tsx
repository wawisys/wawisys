import type { Metadata } from "next";
import Link from "next/link";
import { customAppConnections, listCustomApps, withTenant } from "@wawisys/db";
import { Badge, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { PlanNotice } from "@/components/plan-notice";
import { DEVELOPER_DOCS } from "@/lib/custom-apps";
import { db } from "@/lib/db";
import { limitsOf } from "@/lib/plan";
import { allowed, requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Eigene Apps" };

/** Eigene Apps (Sprint F1): was diese Firma als Entwickler angelegt hat */
export default async function CustomAppsPage() {
  const context = await requirePermission("apikeys:write");
  const { tenant } = context;
  const { limits } = await limitsOf(tenant.tenantId);
  const { apps, connections } = await withTenant(db, tenant.tenantId, async (tx) => ({
    apps: await listCustomApps(tx),
    connections: await customAppConnections(tx),
  }));
  return (
    <>
      <PageHeader title="Eigene Apps">
        {limits.api ? (
          <Link href="/apps/eigene/neu" className={buttonClass("primary")}>
            Neue App
          </Link>
        ) : null}
      </PageHeader>
      <div className="space-y-6">
        {limits.api ? null : (
          <PlanNotice canChange={allowed(context, "billing:write")}>
            Eigene Apps gibt es ab dem Tarif Shop.
          </PlanNotice>
        )}
        <div className="max-w-2xl space-y-2 text-sm text-muted">
          <p>
            Für Agenturen und Entwickler: Verbinde dein Programm mit der Firma deines Kunden, ohne
            dass er dir einen API-Schlüssel schickt. Er sieht die Rechte, stimmt zu und kann den
            Zugang jederzeit beenden. Eine App gilt für deine eigene Firma und eine weitere.
          </p>
          <p>
            <a
              href={DEVELOPER_DOCS}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex min-h-11 items-center underline"
            >
              Anleitung für Entwickler
            </a>
          </p>
        </div>
        {apps.length > 0 ? (
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {apps.map((a) => {
                const firms = connections.filter((c) => c.appId === a.id);
                return (
                  <li key={a.id}>
                    <Link
                      href={`/apps/eigene/${a.id}`}
                      className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-3"
                    >
                      <span className="font-medium">{a.name}</span>
                      {firms.length > 0 ? (
                        <Badge tone="brand">
                          verbunden mit {firms.map((f) => f.company).join(", ")}
                        </Badge>
                      ) : (
                        <Badge>noch nicht verbunden</Badge>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : (
          <p className="text-sm">Noch keine eigene App.</p>
        )}
      </div>
    </>
  );
}
