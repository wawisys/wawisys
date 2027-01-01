import type { Metadata } from "next";
import Link from "next/link";
import { listCustomerGroups, withTenant } from "@wawisys/db";
import { Alert, Badge, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { GroupForm } from "./forms";

/*
 * B2B-Preise (Sprint C12): Kundengruppen mit Rabatt in Prozent und festen Preisen. Kunden einer
 * Gruppe sehen ihre Preise, sobald sie im Shop angemeldet sind (Kundenkonto).
 */

export const metadata: Metadata = { title: "Kundengruppen" };

export default async function GroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ geloescht?: string }>;
}) {
  const context = await requirePermission("customers:read");
  const mayWrite = allowed(context, "customers:write");
  const groups = await withTenant(db, context.tenant.tenantId, (tx) => listCustomerGroups(tx));
  const { geloescht } = await searchParams;
  return (
    <>
      <SectionTabs section="kunden" current="gruppen" />
      <PageHeader title="Kundengruppen" />
      {geloescht ? (
        <Alert tone="success" className="mb-4">
          Gruppe gelöscht – ihre Kunden zahlen wieder die normalen Preise.
        </Alert>
      ) : null}
      <p className="mb-4 max-w-2xl text-sm text-muted">
        Eigene Preise für Händler, Gastro oder Vereine: Eine Gruppe gibt Rabatt in Prozent auf alle
        Einmalkäufe, einzelne Artikel bekommen bei Bedarf einen festen Preis. Kunden der Gruppe
        sehen ihre Preise, sobald sie im Shop unter „Mein Konto“ angemeldet sind. Abos behalten ihre
        eigenen Preise.
      </p>
      {groups.length > 0 ? (
        <Card className="mb-6 p-0">
          <ul className="divide-y divide-border">
            {groups.map((g) => (
              <li key={g.id}>
                <Link
                  href={`/kunden/gruppen/${g.id}`}
                  className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-3"
                >
                  <span className="font-medium">{g.name}</span>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
                    {g.percent > 0 ? <Badge tone="brand">{g.percent} %</Badge> : null}
                    {g.showNet ? <Badge tone="neutral">netto</Badge> : null}
                    <span>
                      {g.customers} {g.customers === 1 ? "Kunde" : "Kunden"} · {g.prices} feste{" "}
                      {g.prices === 1 ? "Preis" : "Preise"}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {mayWrite && groups.length > 0 ? (
        <Card className="mb-6 space-y-3">
          <h2 className="font-medium">Kunden zuordnen</h2>
          <p className="text-sm text-muted">
            Einzeln beim Kunden unter „B2B-Preise“ oder viele auf einmal mit einer CSV- oder
            Excel-Datei.
          </p>
          <Link href="/kunden/gruppen/zuordnen" className={buttonClass("secondary")}>
            Zuordnung importieren
          </Link>
        </Card>
      ) : null}
      {mayWrite ? (
        <Card className="space-y-3">
          <h2 className="font-medium">Neue Gruppe</h2>
          <GroupForm disabled={false} />
        </Card>
      ) : null}
    </>
  );
}
