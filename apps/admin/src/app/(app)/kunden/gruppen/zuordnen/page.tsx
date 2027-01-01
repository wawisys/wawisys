import type { Metadata } from "next";
import { listCustomerGroups, withTenant } from "@wawisys/db";
import { Card, buttonClass } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { AssignmentImportForm } from "./form";

export const metadata: Metadata = { title: "Kunden den Gruppen zuordnen" };

export default async function AssignGroupsPage() {
  const context = await requirePermission("customers:write");
  const groups = await withTenant(db, context.tenant.tenantId, (tx) => listCustomerGroups(tx));
  return (
    <>
      <PageHeader title="Kunden den Gruppen zuordnen" />
      <div className="space-y-6">
        <Card className="space-y-3">
          <p className="text-sm">
            Lade eine CSV- oder Excel-Datei mit Kundennummer oder E-Mail und dem Namen der
            Kundengruppe hoch. Der Probelauf zeigt, was sich ändert, bevor etwas gespeichert wird.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>
              {groups.length > 0
                ? `Deine Gruppen: ${groups.map((g) => g.name).join(", ")}.`
                : "Es gibt noch keine Gruppe. Lege sie zuerst unter Kunden → Gruppen an."}
            </li>
            <li>
              Leere Zellen und Kunden, die nicht in der Datei stehen, bleiben, wie sie sind. „keine“
              nimmt den Kunden aus seiner Gruppe.
            </li>
            <li>Die Datei legt keine neuen Kunden und keine neuen Gruppen an.</li>
          </ul>
          {allowed(context, "customers:export") ? (
            <div className="space-y-2">
              <p className="text-sm text-muted">
                Als Vorlage passt der Kundenexport: Spalte „Kundengruppe“ ausfüllen und die Datei
                hier hochladen. Andere Spalten liest wawisys nicht ein.
              </p>
              <a href="/kunden/export" download className={buttonClass("secondary")}>
                Kunden exportieren
              </a>
            </div>
          ) : null}
        </Card>
        <AssignmentImportForm />
      </div>
    </>
  );
}
