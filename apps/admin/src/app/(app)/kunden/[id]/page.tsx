import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import Link from "next/link";
import {
  archivedOrdersForCustomer,
  formatDeliveryDate,
  getCustomer,
  getInvoiceSettings,
  listCustomerGroups,
  listOrders,
  subscriptionsForCustomer,
  withTenant,
} from "@wawisys/db";
import { formatPrice, formatPriceInput } from "@wawisys/db/catalog";
import { Alert, Badge, Card } from "@wawisys/ui";
import { formatDate, OrderBadges } from "@/components/order-badges";
import { SUBSCRIPTION_STATUS } from "../../abos/labels";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { formatDay } from "@/lib/archive-format";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { deleteCustomerAction } from "../actions";
import { CustomerForm } from "../customer-form";
import { InvoiceTermsForm } from "../invoice-terms-form";
import { CustomerGroupForm } from "../gruppen/forms";

export const metadata: Metadata = { title: "Kunde" };

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" });

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ neu?: string; gespeichert?: string }>;
}) {
  const context = await requirePermission("customers:read");
  const { tenant } = context;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const mayAbos = allowed(context, "subscriptions:read");
  const mayOrders = allowed(context, "orders:read");
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const customer = await getCustomer(tx, id.data);
    if (!customer) return null;
    return {
      customer,
      subscriptions: mayAbos ? await subscriptionsForCustomer(tx, customer) : [],
      orders: mayOrders ? await listOrders(tx, { customerId: customer.id, limit: 20 }) : [],
      invoice: await getInvoiceSettings(tx),
      groups: await listCustomerGroups(tx),
      archived: mayOrders
        ? await archivedOrdersForCustomer(tx, customer.id)
        : { items: [], total: 0 },
    };
  });
  if (!data) notFound();
  const { customer, subscriptions, orders, archived, invoice, groups } = data;
  const mayWrite = allowed(context, "customers:write");
  // Bester Abo-Status für den Kopf: läuft vor gekündigt vor pausiert vor beendet
  const best = ["active", "cancelled", "paused", "failed", "ended"].find((status) =>
    subscriptions.some((s) => s.status === status),
  );
  const flags = await searchParams;
  const notice =
    flags.neu === "1" ? "Kunde angelegt." : flags.gespeichert === "1" ? "Gespeichert." : null;
  const name =
    [customer.firstName, customer.lastName].filter(Boolean).join(" ") ||
    customer.company ||
    customer.email ||
    "Kunde";

  return (
    <>
      <PageHeader title={name}>
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-muted">Kundennummer {customer.number}</span>
          {customer.passwordSetAt ? (
            <Badge tone="neutral">Kundenkonto seit {formatDate(customer.passwordSetAt)}</Badge>
          ) : null}
          {best ? (
            <Badge tone={SUBSCRIPTION_STATUS[best]!.tone}>
              Abo {SUBSCRIPTION_STATUS[best]!.label.toLowerCase()}
            </Badge>
          ) : null}
        </span>
      </PageHeader>
      {notice ? (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      ) : null}
      <CustomerForm
        key={customer.updatedAt.toISOString()}
        initial={{
          id: customer.id,
          email: customer.email ?? "",
          firstName: customer.firstName,
          lastName: customer.lastName,
          company: customer.company ?? "",
          phone: customer.phone ?? "",
          billingAddress: customer.billingAddress,
          shippingAddress: customer.shippingAddress,
          note: customer.note,
        }}
      />

      <Card className="mt-6 space-y-3">
        <h2 className="font-medium">B2B-Preise</h2>
        {groups.length > 0 ? (
          <CustomerGroupForm
            customerId={customer.id}
            groupId={customer.customerGroupId}
            groups={groups}
            disabled={!mayWrite}
          />
        ) : (
          <p className="text-sm text-muted">
            Noch keine Kundengruppe.{" "}
            <Link href="/kunden/gruppen" className="underline">
              Kundengruppen anlegen
            </Link>
          </p>
        )}
        <p className="text-xs text-muted">
          Die Preise der Gruppe gelten im Shop, sobald der Kunde unter „Mein Konto“ angemeldet ist.
        </p>
      </Card>

      <Card className="mt-6 space-y-3">
        <h2 className="font-medium">Kauf auf Rechnung</h2>
        <InvoiceTermsForm
          customerId={customer.id}
          invoiceAllowed={customer.invoiceAllowed}
          paymentTermDays={customer.paymentTermDays}
          creditLimit={customer.creditLimit === null ? "" : formatPriceInput(customer.creditLimit)}
          defaultTermDays={invoice.termDays}
          enabled={invoice.enabled}
          disabled={!mayWrite}
        />
      </Card>

      {mayAbos && subscriptions.length > 0 ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Abos</h2>
          <ul className="divide-y divide-border text-sm">
            {subscriptions.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/abos/${s.id}`}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 hover:underline"
                >
                  <span>
                    <span className="font-medium">Abo {s.number}</span> · {s.planName}
                    <span className="block text-xs text-muted">{s.items}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-muted">
                      {s.nextAt
                        ? `nächste ${formatDeliveryDate(s.nextAt)}`
                        : "keine weitere Lieferung"}
                    </span>
                    <Badge tone={SUBSCRIPTION_STATUS[s.status]!.tone}>
                      {SUBSCRIPTION_STATUS[s.status]!.label}
                    </Badge>
                    {s.openCancellation ? <Badge tone="danger">Kündigung prüfen</Badge> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {mayOrders ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Bestellungen</h2>
          {orders.length === 0 ? (
            <p className="text-sm text-muted">Noch keine Bestellungen.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/bestellungen/${o.id}`}
                    className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 hover:underline"
                  >
                    <span>
                      <span className="font-mono font-medium">{o.number}</span> ·{" "}
                      {formatDate(o.createdAt)}
                    </span>
                    <span className="flex items-center gap-2">
                      <OrderBadges order={o} />
                      <span className="tabular-nums">{formatPrice(o.total)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {mayOrders && archived.total > 0 ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Frühere Bestellungen (Archiv)</h2>
          <p className="text-sm text-muted">Aus dem alten System, nur zum Nachschlagen.</p>
          <ul className="divide-y divide-border text-sm">
            {archived.items.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/bestellungen/archiv/${d.id}`}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 hover:underline"
                >
                  <span>
                    <span className="font-mono font-medium">{d.number}</span> · {formatDay(d.date)}
                  </span>
                  <span className="flex items-center gap-2">
                    {d.status ? <span className="text-muted">{d.status}</span> : null}
                    <span className="tabular-nums">{formatPrice(d.totalGross)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {archived.total > archived.items.length ? (
            <p className="text-sm text-muted">
              {archived.items.length} von {archived.total} – alle unter Bestellungen → Archiv.
            </p>
          ) : null}
        </Card>
      ) : null}

      <Card className="mt-6 space-y-3">
        <h2 className="font-medium">Verwalten</h2>
        <p className="text-sm text-muted">Angelegt am {dateFormat.format(customer.createdAt)}.</p>
        <form action={deleteCustomerAction}>
          <input type="hidden" name="id" value={customer.id} />
          <ConfirmButton
            variant="danger"
            question={`Kunde „${name}“ mit allen Daten endgültig löschen?`}
          >
            Kunde löschen
          </ConfirmButton>
        </form>
        <p className="text-sm text-muted">
          Für Löschanfragen nach DSGVO. Später, mit Rechnungen, bleiben deren Pflichtangaben wegen
          der Aufbewahrungsfrist erhalten.
        </p>
      </Card>
    </>
  );
}
