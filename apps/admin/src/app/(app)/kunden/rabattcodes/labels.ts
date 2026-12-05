import { describeDiscountCode, formatPrice, type DiscountCodeListItem } from "@wawisys/db";
import type { BadgeTone } from "@wawisys/ui";

const day = (d: Date) =>
  d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium" });

/** Stand eines Codes für die Liste: aktiv, geplant, abgelaufen, aufgebraucht, pausiert */
export function codeState(
  c: DiscountCodeListItem,
  now = new Date(),
): { label: string; tone: BadgeTone } {
  if (!c.active) return { label: "Pausiert", tone: "neutral" };
  if (c.endsAt && now >= c.endsAt) return { label: "Abgelaufen", tone: "neutral" };
  if (c.usageLimit !== null && c.redemptions >= c.usageLimit)
    return { label: "Aufgebraucht", tone: "neutral" };
  if (c.startsAt && now < c.startsAt) return { label: `Ab ${day(c.startsAt)}`, tone: "info" };
  return { label: "Aktiv", tone: "brand" };
}

/** „10 % ab 30,00 € · bis 31.12.2026 · 1× je Kunde · nur erste Bestellung“ */
export function codeConditions(c: DiscountCodeListItem): string {
  return [
    describeDiscountCode(c) + (c.minSubtotal ? ` ab ${formatPrice(c.minSubtotal)}` : ""),
    c.endsAt ? `bis ${day(new Date(c.endsAt.getTime() - 1))}` : null,
    c.perCustomerLimit ? `${c.perCustomerLimit}× je Kunde` : null,
    c.firstOrderOnly ? "nur erste Bestellung" : null,
    c.subscriptionScope === "forever"
      ? "Abo: jede Lieferung"
      : c.subscriptionScope === "limited"
        ? `Abo: ${c.subscriptionDeliveries} Lieferungen`
        : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
