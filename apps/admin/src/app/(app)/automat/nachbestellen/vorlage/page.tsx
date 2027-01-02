import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  effectiveReorderTemplate,
  fillReorderTemplate,
  getSupplier,
  listSuppliers,
  packingSender,
  REORDER_BODY,
  REORDER_PLACEHOLDERS,
  REORDER_SUBJECT,
  reorderConfig,
  withTenant,
} from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { TemplateForm } from "../forms";

export const metadata: Metadata = { title: "Mailvorlage – Nachbestellen" };

/** Bestellmail des Nachbestellens: eine Vorlage für alle, je Lieferant anpassbar (M21) */
export default async function ReorderTemplatePage({
  searchParams,
}: {
  searchParams: Promise<{ lieferant?: string | string[] }>;
}) {
  const context = await requirePermission("purchasing:write");
  await requirePermission("automations:approve");
  const param = (await searchParams).lieferant;
  const supplierId = param === undefined ? null : z.uuid().safeParse(param);
  if (supplierId && !supplierId.success) notFound();
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => ({
    config: await reorderConfig(tx),
    supplier: supplierId ? await getSupplier(tx, supplierId.data) : null,
    suppliers: await listSuppliers(tx, { activeOnly: true }),
    sender: await packingSender(tx, context.tenant.name),
  }));
  const { config, supplier, suppliers, sender } = data;
  if (supplierId && !supplier) notFound();
  const preview = fillReorderTemplate(effectiveReorderTemplate(config, supplier), {
    number: "EK-1005",
    company: sender.name,
    supplier: supplier?.name ?? "Rösterei Nord",
    contactName: supplier ? supplier.contactName : "Frau Bohne",
    customerNumber: supplier ? supplier.customerNumber : "K-4711",
    expected: "12.01.2027",
    lines: [{ quantity: 20, title: "Kaffee 500 g", sku: "KAFFEE-500", supplierSku: "RN-500" }],
  });
  const own = suppliers.filter((s) => s.orderMailSubject || s.orderMailBody);

  return (
    <>
      <PageHeader title={supplier ? `Mailvorlage für ${supplier.name}` : "Mailvorlage"} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="space-y-4">
          <p className="text-sm text-muted">
            {supplier ? (
              <>
                Gilt nur für {supplier.name} und geht der{" "}
                <Link href="/automat/nachbestellen/vorlage" className="underline">
                  Vorlage der Firma
                </Link>{" "}
                vor.
              </>
            ) : (
              "Gilt für alle Lieferanten ohne eigene Vorlage. Die Bestellung hängt immer als PDF an."
            )}
          </p>
          <TemplateForm
            key={supplier?.id ?? "firma"}
            supplierId={supplier?.id ?? ""}
            subject={supplier ? supplier.orderMailSubject : config.mailSubject}
            body={supplier ? supplier.orderMailBody : config.mailBody}
            subjectPlaceholder={(supplier && config.mailSubject) || REORDER_SUBJECT}
            bodyPlaceholder={(supplier && config.mailBody) || REORDER_BODY}
          />
        </Card>
        <div className="space-y-4">
          <Card className="space-y-2" data-vorschau="">
            <h2 className="font-semibold">Vorschau (gespeicherter Stand)</h2>
            <p className="text-sm font-medium break-words">{preview.subject}</p>
            <p className="text-sm break-words whitespace-pre-line">{preview.body}</p>
          </Card>
          <Card className="space-y-2">
            <h2 className="font-semibold">Platzhalter</h2>
            <dl className="space-y-2 text-sm">
              {Object.entries(REORDER_PLACEHOLDERS).map(([name, text]) => (
                <div key={name}>
                  <dt className="font-mono">{`{{${name}}}`}</dt>
                  <dd className="text-muted">{text}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-muted">
              Ist eine Angabe leer, z. B. die Kundennummer, fällt ihre Zeile weg.
            </p>
          </Card>
          {!supplier && suppliers.length > 0 ? (
            <Card className="space-y-2">
              <h2 className="font-semibold">Je Lieferant anpassen</h2>
              <ul className="divide-y divide-border">
                {suppliers.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={`/automat/nachbestellen/vorlage?lieferant=${s.id}`}
                      className="flex min-h-11 items-center justify-between gap-2 text-sm"
                    >
                      {s.name}
                      <span className="text-muted">
                        {own.includes(s) ? "eigene Vorlage" : "wie Firma"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
