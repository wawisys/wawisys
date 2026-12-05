import type { Metadata } from "next";
import Link from "next/link";
import {
  getShippingAccount,
  orderParcelWeight,
  ordersAwaitingLabel,
  withTenant,
  zoneOptionFor,
} from "@wawisys/db";
import { buttonClass, Card } from "@wawisys/ui";
import { formatDate } from "@/components/order-badges";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { dhlProductOf } from "@/lib/dhl";
import { EU_COUNTRIES } from "@/lib/labels";
import { MAX_LABELS_PER_PDF } from "@/lib/sendcloud";
import { requirePermission } from "@/lib/session";
import { BulkLabelForm, type BulkOrder } from "./bulk-form";

export const metadata: Metadata = { title: "Etiketten erstellen" };

/** Sammeletiketten (P1 Schritt 3): bezahlte Bestellungen ohne Etikett auf einmal versandfertig */
export default async function BulkLabelsPage() {
  const { tenant } = await requirePermission("orders:ship");
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const sendcloud = await getShippingAccount(tx, "sendcloud");
    const dhl = await getShippingAccount(tx, "dhl");
    if (!sendcloud && !dhl) return null;
    const list: BulkOrder[] = [];
    for (const o of await ordersAwaitingLabel(tx)) {
      const country = o.shippingAddress?.country ?? "";
      const zone = EU_COUNTRIES.has(country) ? await zoneOptionFor(tx, country) : null;
      const isDhl = !!dhlProductOf(zone?.code);
      // Testbestellungen: DHL-Sandbox bzw. Sendclouds kostenloses Test-Etikett
      const option = o.test
        ? isDhl
          ? { name: `${zone!.name} (Test)` }
          : sendcloud
            ? { name: "Test-Etikett (kostenlos)" }
            : null
        : zone;
      const account = (isDhl ? dhl : sendcloud) ?? dhl ?? sendcloud!;
      list.push({
        id: o.id,
        number: o.number,
        name: o.shippingAddress?.name ?? "",
        country,
        date: formatDate(o.createdAt),
        option: option?.name ?? null,
        weightKg: ((await orderParcelWeight(tx, o.id, account)) / 1000).toLocaleString("de-DE"),
      });
    }
    return list;
  });

  return (
    <>
      <PageHeader title="Etiketten erstellen">
        <Link href="/bestellungen?status=paid" className={buttonClass("secondary")}>
          Zu den Bestellungen
        </Link>
      </PageHeader>
      {data === null ? (
        <Card className="space-y-2">
          <p className="text-sm">
            Für Versandetiketten zuerst{" "}
            <Link href="/einstellungen/versand" className="font-medium text-brand underline">
              Sendcloud oder DHL unter Einstellungen → Versand verbinden
            </Link>
            .
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Bezahlte Bestellungen ohne Etikett, älteste zuerst. Jede bekommt die Versandart ihrer
            Zone und ihr berechnetes Gewicht; einzeln anpassen kannst du das in der Bestellung.
          </p>
          <BulkLabelForm orders={data} max={MAX_LABELS_PER_PDF} />
        </div>
      )}
    </>
  );
}
