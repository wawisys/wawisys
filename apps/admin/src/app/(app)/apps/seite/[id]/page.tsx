import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { customAppPages, withTenant } from "@wawisys/db";
import { Alert } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { API_PLAN_MESSAGE, limitsOf } from "@/lib/plan";
import { requireTenant } from "@/lib/session";
import { AppFrame } from "./frame";

export const metadata: Metadata = { title: "App" };

/** Seite einer verbundenen App (Sprint F2). Öffnen darf, wer alle Rechte der App selbst hat. */
export default async function AppPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requireTenant();
  const { id } = await params;
  const [pages, { limits }] = await Promise.all([
    withTenant(db, tenant.tenantId, (tx) => customAppPages(tx, tenant.role)),
    limitsOf(tenant.tenantId),
  ]);
  const app = pages.find((p) => p.installationId === id);
  if (!app) notFound();
  return (
    <div data-wide="">
      <PageHeader title={app.name} />
      <p className="-mt-3 mb-4 break-words text-sm text-muted">
        Diese Seite kommt von {app.developerName} ({new URL(app.url).host}), nicht von wawisys. Gib
        hier nie dein wawisys-Passwort ein.
      </p>
      {limits.api ? (
        <AppFrame installationId={app.installationId} name={app.name} url={app.url} />
      ) : (
        <Alert tone="info">{API_PLAN_MESSAGE}</Alert>
      )}
    </div>
  );
}
