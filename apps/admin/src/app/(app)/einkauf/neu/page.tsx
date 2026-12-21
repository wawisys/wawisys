import type { Metadata } from "next";
import Link from "next/link";
import { listSuppliers, withTenant } from "@wawisys/db";
import { Button, buttonClass, Card, Field } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { createPurchaseOrderAction } from "../actions";
import { StateForm } from "../forms";
import { selectClass } from "../ui";

export const metadata: Metadata = { title: "Neue Bestellung" };

/** Leeren Entwurf beim gewählten Lieferanten anlegen; Positionen folgen auf der Bestellseite */
export default async function NewPurchaseOrderPage() {
  const { tenant } = await requirePermission("purchasing:write");
  const suppliers = await withTenant(db, tenant.tenantId, (tx) =>
    listSuppliers(tx, { activeOnly: true }),
  );
  return (
    <>
      <PageHeader title="Neue Bestellung" />
      <Card>
        {suppliers.length === 0 ? (
          <div className="space-y-3">
            <p className="text-muted">Lege zuerst einen Lieferanten an.</p>
            <Link href="/einkauf/lieferanten/neu" className={buttonClass("primary")}>
              Neuer Lieferant
            </Link>
          </div>
        ) : (
          <StateForm action={createPurchaseOrderAction} className="space-y-4">
            <Field label="Lieferant" htmlFor="supplierId">
              <select id="supplierId" name="supplierId" className={selectClass} required>
                <option value="">Bitte wählen</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Button type="submit">Entwurf anlegen</Button>
          </StateForm>
        )}
      </Card>
    </>
  );
}
