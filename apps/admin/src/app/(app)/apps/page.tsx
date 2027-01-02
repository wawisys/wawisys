import type { Metadata } from "next";
import { APPS } from "@wawisys/apps";
import Link from "next/link";
import { AppBrowser } from "@wawisys/apps/browser";
import {
  appBlockStatus,
  customAppPages,
  listCustomAppInstallations,
  withTenant,
} from "@wawisys/db";
import { buttonClass } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { tenantApps } from "@/lib/apps";
import { db } from "@/lib/db";
import { allowed, requireTenant } from "@/lib/session";
import { ConnectedApps } from "./connected-apps";

export const metadata: Metadata = { title: "Apps" };

/** Einstellungen → Apps: Katalog mit dem, was diese Firma installiert hat. Ansehen darf jede Rolle. */
export default async function AppsPage() {
  const context = await requireTenant();
  const { tenant } = context;
  const [{ installed }, [installations, pages, blocks]] = await Promise.all([
    tenantApps(tenant.tenantId),
    withTenant(
      db,
      tenant.tenantId,
      async (tx) =>
        [
          await listCustomAppInstallations(tx),
          await customAppPages(tx, tenant.role),
          await appBlockStatus(tx),
        ] as const,
    ),
  ]);
  return (
    <>
      <PageHeader title="Apps">
        {allowed(context, "apikeys:write") ? (
          <Link href="/apps/eigene" className={buttonClass("secondary")}>
            Eigene Apps
          </Link>
        ) : null}
      </PageHeader>
      <p className="-mt-3 mb-6 max-w-2xl text-muted">
        Erweitere wawisys um Umzug, Zahlung, Versand und mehr. Jede App bekommt nur die Rechte, die
        du beim Installieren freigibst.
      </p>
      <ConnectedApps
        installations={installations}
        canManage={allowed(context, "apps:write")}
        blocks={blocks}
        openable={pages.map((p) => p.installationId)}
      />
      <AppBrowser apps={APPS} installed={installed} developerHref="/api/v1/openapi.json" />
    </>
  );
}
