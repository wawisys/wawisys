import type { Metadata } from "next";
import { getAutomation, mhdWeeklyConfig, withTenant } from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { AutomatTabs } from "../tabs";
import { SettingsForm } from "./settings-form";

/* KI Automat (Sprint 3) – Einstellungen: nur Inhaber ändern Modus und Grenzen (im Protokoll) */

export const metadata: Metadata = { title: "Einstellungen – KI Automat" };

export default async function AutomatSettingsPage() {
  const context = await requirePermission("automations:write");
  const automation = await withTenant(db, context.tenant.tenantId, (tx) =>
    getAutomation(tx, context.tenant.tenantId),
  );
  return (
    <>
      <PageHeader title="KI Automat" />
      <AutomatTabs context={context} current="einstellungen" />
      <Card className="space-y-4">
        <div>
          <h2 className="font-semibold">MHD-Wochenangebot</h2>
          <p className="text-sm text-muted">
            Infrage kommen Chargen mit MHD (kein Verbrauchsdatum) von aktiven Artikeln mit Bild,
            frei und im Shop-Lager. Empfehlung: die ersten vier Läufe mit Freigabe.
          </p>
        </div>
        <SettingsForm
          enabled={automation.enabled}
          mode={automation.mode}
          config={mhdWeeklyConfig(automation.config)}
        />
      </Card>
    </>
  );
}
