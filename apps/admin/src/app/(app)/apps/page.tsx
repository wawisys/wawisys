import type { Metadata } from "next";
import { APPS } from "@wawisys/apps";
import { AppBrowser } from "@wawisys/apps/browser";
import { PageHeader } from "@/components/page-header";
import { tenantApps } from "@/lib/apps";
import { requireTenant } from "@/lib/session";

export const metadata: Metadata = { title: "Apps" };

/** Einstellungen → Apps: Katalog mit dem, was diese Firma installiert hat. Ansehen darf jede Rolle. */
export default async function AppsPage() {
  const { tenant } = await requireTenant();
  const { installed } = await tenantApps(tenant.tenantId);
  return (
    <>
      <PageHeader title="Apps" />
      <p className="-mt-3 mb-6 max-w-2xl text-muted">
        Erweitere wawisys um Umzug, Zahlung, Versand und mehr. Jede App bekommt nur die Rechte, die
        du beim Installieren freigibst.
      </p>
      <AppBrowser apps={APPS} installed={installed} developerHref="/api/v1/openapi.json" />
    </>
  );
}
