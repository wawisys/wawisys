import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getCustomerGroup, listGroupPrices, netPrice, withTenant } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Alert, Button, buttonClass, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { deleteGroupAction, removePriceAction } from "../actions";
import { GroupForm, PriceForm } from "../forms";

export const metadata: Metadata = { title: "Kundengruppe" };

export default async function GroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ neu?: string }>;
}) {
  const context = await requirePermission("customers:read");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const group = await getCustomerGroup(tx, id.data);
    return group ? { group, prices: await listGroupPrices(tx, group.id) } : null;
  });
  if (!data) notFound();
  const { group, prices } = data;
  const mayWrite = allowed(context, "customers:write");
  const { neu } = await searchParams;
  const shown = (gross: number, rate: number) => (group.showNet ? netPrice(gross, rate) : gross);
  return (
    <>
      <SectionTabs section="kunden" current="gruppen" />
      <PageHeader title={group.name}>
        <Link
          href="/kunden/gruppen"
          className="inline-flex min-h-11 items-center text-sm underline"
        >
          Alle Gruppen
        </Link>
      </PageHeader>
      {neu ? (
        <Alert tone="success" className="mb-4">
          Gruppe angelegt. Ordne jetzt beim Kunden die Gruppe zu und setze bei Bedarf feste Preise.
        </Alert>
      ) : null}

      <Card className="mb-6 space-y-3">
        <h2 className="font-medium">Gruppe</h2>
        <GroupForm group={group} disabled={!mayWrite} />
      </Card>

      <Card className="mb-6 space-y-4">
        <h2 className="font-medium">Feste Preise</h2>
        <p className="text-sm text-muted">
          Ein fester Preis gilt statt des Rabatts – aber nie teurer als der normale Preis.
          {group.showNet ? " Preise netto, wawisys rechnet die MwSt. der Variante dazu." : ""}{" "}
          Mengenrabatte nur für diese Gruppe legst du am Artikel unter „Staffelpreise“ an oder lädst
          sie mit der Preisliste hoch.
        </p>
        <div className="flex flex-wrap gap-3">
          <a href={`/kunden/gruppen/${group.id}/preisliste`} className={buttonClass("secondary")}>
            Preisliste herunterladen
          </a>
          {mayWrite ? (
            <Link
              href={`/kunden/gruppen/${group.id}/preisliste/import`}
              className={buttonClass("secondary")}
            >
              Preisliste importieren
            </Link>
          ) : null}
        </div>
        {prices.length > 0 ? (
          <ul className="divide-y divide-border text-sm">
            {prices.map((p) => (
              <li
                key={p.variantId}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span className="min-w-0">
                  <span className="font-medium">{p.productTitle}</span>
                  {p.label ? <span className="text-muted"> ({p.label})</span> : null}
                  <span className="block font-mono text-xs text-muted">{p.sku}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="tabular-nums">
                    {formatPrice(shown(p.priceGross, p.taxRate))}
                    <span className="text-muted">
                      {" "}
                      statt {formatPrice(shown(p.listPrice, p.taxRate))}
                    </span>
                  </span>
                  {mayWrite ? (
                    <form action={removePriceAction}>
                      <input type="hidden" name="groupId" value={group.id} />
                      <input type="hidden" name="variantId" value={p.variantId} />
                      <Button
                        type="submit"
                        variant="secondary"
                        aria-label={`Preis für ${p.sku} entfernen`}
                      >
                        Entfernen
                      </Button>
                    </form>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">Noch keine festen Preise.</p>
        )}
        {mayWrite ? <PriceForm groupId={group.id} net={group.showNet} /> : null}
      </Card>

      {mayWrite ? (
        <Card className="space-y-3">
          <h2 className="font-medium">Gruppe löschen</h2>
          <p className="text-sm text-muted">
            Die Kunden der Gruppe zahlen danach wieder die normalen Preise. Bestellungen ändern sich
            nicht.
          </p>
          <form action={deleteGroupAction}>
            <input type="hidden" name="id" value={group.id} />
            <ConfirmButton
              variant="danger"
              question={`Gruppe „${group.name}“ löschen? Ihre Kunden zahlen dann wieder die normalen Preise.`}
            >
              Gruppe löschen
            </ConfirmButton>
          </form>
        </Card>
      ) : null}
    </>
  );
}
