import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getCustomerGroup, withTenant } from "@wawisys/db";
import { buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { GroupPriceImportForm } from "./form";

export const metadata: Metadata = { title: "Preisliste importieren" };

export default async function GroupPriceImportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { tenant } = await requirePermission("customers:write");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const group = await withTenant(db, tenant.tenantId, (tx) => getCustomerGroup(tx, id.data));
  if (!group) notFound();
  return (
    <>
      <PageHeader title={`Preisliste für „${group.name}“`}>
        <Link href={`/kunden/gruppen/${group.id}`} className={buttonClass("primary")}>
          Zur Gruppe
        </Link>
      </PageHeader>
      <div className="space-y-6">
        <Card className="space-y-3">
          <p className="text-sm">
            Lade eine CSV- oder Excel-Datei mit Artikelnummer, Gruppenpreis und Staffelpreisen hoch.
            Der Probelauf zeigt, was sich ändert, bevor etwas gespeichert wird.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>
              {group.showNet
                ? "Alle Beträge sind netto. wawisys rechnet die MwSt. der Variante dazu."
                : "Alle Beträge sind brutto."}
            </li>
            <li>
              Leere Zellen und Artikel, die nicht in der Datei stehen, bleiben, wie sie sind.
              „keiner“ beim Preis und „keine“ bei den Staffelpreisen entfernen sie.
            </li>
            <li>
              Staffeln: „ab 10: 8,50; ab 50: 7,90“ gilt für die Variante, „ab 10: 5 %“ für den
              ganzen Artikel. Gefüllte Zellen ersetzen die bisherige Staffel der Gruppe.
            </li>
            <li>
              Eine Vorlage mit allen Artikeln bekommst du auf der Gruppenseite mit „Preisliste
              herunterladen“.
            </li>
          </ul>
        </Card>
        <GroupPriceImportForm groupId={group.id} />
      </div>
    </>
  );
}
