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
  mollie: "Mollie",
  paypal: "PayPal",
  stripe: "Stripe (Karte)",
  prepaid: "Vorab bezahlt (Prepaid-Abo)",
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
  const status =
    order.status === "shipped" && !order.ships
      ? { label: "Erledigt", tone: "neutral" as const }
      : ORDER_STATUS[order.status];
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone={status.tone}>{status.label}</Badge>
      {order.test ? <Badge tone="warning">Test</Badge> : null}
      {order.subscription || order.subscriptionContractId ? <Badge tone="info">Abo</Badge> : null}
    </span>
  );
}
