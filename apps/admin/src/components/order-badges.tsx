import type { Order } from "@wawisys/db";
import { Badge, type BadgeTone } from "@wawisys/ui";

export const ORDER_STATUS: Record<Order["status"], { label: string; tone: BadgeTone }> = {
  new: { label: "Neu", tone: "info" },
  paid: { label: "Bezahlt", tone: "brand" },
  shipped: { label: "Versendet", tone: "neutral" },
  cancelled: { label: "Storniert", tone: "danger" },
};

export const PAYMENT_LABELS: Record<string, string> = {
  prepayment: "Vorkasse (Überweisung)",
  invoice: "Kauf auf Rechnung",
  mollie: "Mollie",
  paypal: "PayPal",
  stripe: "Stripe (Karte)",
  prepaid: "Vorab bezahlt (Prepaid-Abo)",
  ebay: "Bei eBay bezahlt",
  amazon: "Bei Amazon bezahlt",
  otto: "Bei OTTO bezahlt",
};

export function formatDate(date: Date) {
  return date.toLocaleString("de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  });
}

export function OrderBadges({ order }: { order: Order & { subscription?: boolean } }) {
  // Ohne Paket (S8) heißt „versendet“ erledigt
  // Kauf auf Rechnung (O2): „paid“ heißt dort nur „zu versenden“, bezahlt ist erst paidAt
  const openInvoice = order.paymentProvider === "invoice" && !order.paidAt;
  const status =
    order.status === "shipped" && !order.ships
      ? { label: "Erledigt", tone: "neutral" as const }
      : openInvoice && order.status === "paid"
        ? { label: "Auf Rechnung", tone: "brand" as const }
        : ORDER_STATUS[order.status];
  const overdue =
    openInvoice && order.status === "shipped" && order.paymentDueAt
      ? order.paymentDueAt < new Date()
      : false;
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone={status.tone}>{status.label}</Badge>
      {order.status === "paid" && order.partiallyShippedAt ? (
        <Badge tone="info">Teilweise versendet</Badge>
      ) : null}
      {openInvoice && order.status === "shipped" ? (
        <Badge tone={overdue ? "danger" : "warning"}>
          {overdue ? "Rechnung überfällig" : "Rechnung offen"}
        </Badge>
      ) : null}
      {order.channel === "ebay" ? <Badge tone="info">eBay</Badge> : null}
      {order.channel === "amazon" ? <Badge tone="info">Amazon</Badge> : null}
      {order.channel === "otto" ? <Badge tone="info">OTTO</Badge> : null}
      {order.test ? <Badge tone="warning">Test</Badge> : null}
      {order.subscription || order.subscriptionContractId ? <Badge tone="info">Abo</Badge> : null}
    </span>
  );
}
