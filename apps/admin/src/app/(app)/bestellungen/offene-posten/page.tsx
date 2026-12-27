import type { Metadata } from "next";
import Link from "next/link";
import {
  daysOverdue,
  dunningLabel,
  getInvoiceSettings,
  invoiceStates,
  listOpenItems,
  withTenant,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { formatDeliveryDate } from "@wawisys/db/subscriptions";
import { Badge, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { DunningForm, InvoicePaidForm } from "../[id]/order-actions";

export const metadata: Metadata = { title: "Offene Posten" };

/**
 * Offene Posten (Phase O2): versendete Rechnungen ohne Zahlungseingang, älteste Fälligkeit
 * zuerst. Je Zeile Zahlung buchen oder die nächste Mahnstufe schicken.
 */
export default async function OpenItemsPage() {
  const context = await requirePermission("orders:read");
  const { tenant } = context;
  const mayPay = allowed(context, "orders:pay");
  const now = new Date();
  const { items, settings, states } = await withTenant(db, tenant.tenantId, async (tx) => {
    const items = await listOpenItems(tx, { includeTest: true });
    const settings = await getInvoiceSettings(tx);
    // Rest nach Teilzahlungen, mit Mahngebühren und Zinsen (O3)
    const states = await invoiceStates(
      tx,
      items.map((i) => ({
        id: i.id,
        total: i.total,
        credited: i.credited,
        billingAddress: { company: i.company },
      })),
      now,
      settings,
    );
    return { items, settings, states };
  });
  const openOf = (i: (typeof items)[number]) =>
    states.get(i.id)?.open ?? i.total - i.credited + i.dunningFees - i.paidAmount;
  const today = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const real = items.filter((i) => !i.test);
  const sum = real.reduce((a, i) => a + openOf(i), 0);
  const overdue = real.filter((i) => daysOverdue(i.paymentDueAt, now) > 0);
  const overdueSum = overdue.reduce((a, i) => a + openOf(i), 0);

  return (
    <>
      <PageHeader title="Offene Posten">
        <Link href="/bestellungen" className={buttonClass("secondary")}>
          Zu den Bestellungen
        </Link>
      </PageHeader>
      {items.length === 0 ? (
        <Card className="text-center">
          <p className="text-muted">
            {settings.enabled
              ? "Keine offene Rechnung – alles bezahlt."
              : "Kauf auf Rechnung ist aus. Einschalten unter Einstellungen → Zahlung, freigeben je Kunde."}
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Card className="space-y-1 p-4">
              <p className="text-sm text-muted">Offen insgesamt</p>
              <p className="text-2xl font-semibold">{formatPrice(sum)}</p>
              <p className="text-sm text-muted">{real.length} Rechnungen</p>
            </Card>
            <Card className="space-y-1 p-4">
              <p className="text-sm text-muted">Davon überfällig</p>
              <p className="text-2xl font-semibold text-danger">{formatPrice(overdueSum)}</p>
              <p className="text-sm text-muted">{overdue.length} Rechnungen</p>
            </Card>
          </div>
          <ul className="divide-y divide-border rounded-card border border-border bg-surface">
            {items.map((item) => {
              const late = daysOverdue(item.paymentDueAt, now);
              const next =
                item.dunningLevel < settings.levels
                  ? dunningLabel(item.dunningLevel + 1, settings.levels)
                  : null;
              return (
                <li key={item.id} className="space-y-3 px-4 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link href={`/bestellungen/${item.id}`} className="min-w-0 hover:underline">
                      <span className="block font-medium">
                        <span className="font-mono">{item.number}</span> ·{" "}
                        {item.company ?? item.name}
                      </span>
                      <span className="block text-sm text-muted">
                        {item.invoiceNumber ? `Rechnung ${item.invoiceNumber} · ` : ""}
                        {item.paymentDueAt
                          ? `fällig am ${formatDeliveryDate(item.paymentDueAt)}`
                          : "ohne Fälligkeit"}
                      </span>
                    </Link>
                    <span className="flex flex-wrap items-center justify-end gap-1 text-right">
                      <strong className="mr-1">{formatPrice(openOf(item))}</strong>
                      {item.paidAmount > 0 ? (
                        <Badge tone="neutral">{formatPrice(item.paidAmount)} bezahlt</Badge>
                      ) : null}
                      {late > 0 ? (
                        <Badge tone="danger">{late} Tage überfällig</Badge>
                      ) : (
                        <Badge tone="neutral">nicht fällig</Badge>
                      )}
                      {item.dunningLevel > 0 ? (
                        <Badge tone="warning">
                          {dunningLabel(item.dunningLevel, settings.levels)}
                        </Badge>
                      ) : null}
                      {item.test ? <Badge tone="warning">Test</Badge> : null}
                    </span>
                  </div>
                  {mayPay ? (
                    <div className="flex flex-wrap items-end gap-3">
                      <InvoicePaidForm
                        id={item.id}
                        today={today}
                        open={openOf(item)}
                        question={`Zahlungseingang für Bestellung ${item.number} buchen?`}
                      />
                      {next ? (
                        <DunningForm
                          id={item.id}
                          label={next}
                          question={`${next} zu Bestellung ${item.number} an ${item.email} senden?`}
                        />
                      ) : (
                        <p className="text-sm text-muted">Alle Mahnstufen verschickt.</p>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-muted">
            Summen ohne Testbestellungen, nach Teilzahlungen, mit Mahngebühren
            {settings.interestEnabled ? " und Verzugszinsen bis heute" : ""}. Mahngebühren und
            Zinsen sind nicht umsatzsteuerbar und stehen nicht in der Rechnung oder im DATEV-Export.
          </p>
        </div>
      )}
    </>
  );
}
