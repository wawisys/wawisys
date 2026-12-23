import type { InvoiceData } from "./invoice-rules.js";
import { taxGroups } from "./order-rules.js";
import type { RefundStatus, ReturnReason } from "./schema/returns.js";

export {
  REFUND_STATUSES,
  RETURN_REASONS,
  type RefundStatus,
  type ReturnReason,
} from "./schema/returns.js";

/*
 * Rücksendungen und Gutschriften (Sprint C8) ohne Datenbank: Was darf noch zurück, wie viel wird
 * erstattet, wie sieht die Gutschrift aus.
 *
 * Beträge brutto in Cent. Eine Position erstattet ihren Preis nach Abzug des Rabattanteils
 * (`order_items.discount`) anteilig zur Menge; die letzte Rücksendung einer Position bekommt den
 * Rest, damit sich Rundungen nicht aufsummieren und nie mehr erstattet wird als bezahlt.
 */

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = {
  withdrawal: "Widerruf",
  defective: "Defekt oder beschädigt",
  wrong_item: "Falscher Artikel geliefert",
  other: "Sonstiges",
};

export const REFUND_STATUS_LABELS: Record<RefundStatus, string> = {
  open: "Erstattung offen",
  refunded: "Erstattet",
  manual: "Selbst überweisen",
  credited: "Mit Rechnung verrechnet",
  none: "Ohne Erstattung",
};

export interface ReturnableItem {
  id: string;
  quantity: number;
  lineTotal: number;
  discount: number;
  /** Gratis-Geschenk (S6): 0 € – kann zurück, wird aber nicht erstattet */
  gift?: boolean;
}

export interface ReturnedLine {
  orderItemId: string;
  quantity: number;
  amount: number;
}

export interface ReturnLineInput {
  orderItemId: string;
  quantity: number;
  restock: boolean;
}

export class ReturnRuleError extends Error {}

/** Was je Position noch zurückkommen kann (Menge und Betrag) */
export function remaining(
  items: ReturnableItem[],
  returned: ReturnedLine[],
): Map<string, { quantity: number; amount: number }> {
  const result = new Map<string, { quantity: number; amount: number }>();
  for (const item of items) {
    const earlier = returned.filter((r) => r.orderItemId === item.id);
    result.set(item.id, {
      quantity: item.quantity - earlier.reduce((a, r) => a + r.quantity, 0),
      amount: item.lineTotal - item.discount - earlier.reduce((a, r) => a + r.amount, 0),
    });
  }
  return result;
}

/** Erstattung einer Position für `quantity` Stück (nach Rabattanteil) */
export function lineRefund(
  item: ReturnableItem,
  quantity: number,
  left: { quantity: number; amount: number },
): number {
  if (quantity === left.quantity) return Math.max(left.amount, 0);
  const paid = item.lineTotal - item.discount;
  return Math.min(Math.round((paid * quantity) / item.quantity), Math.max(left.amount, 0));
}

/**
 * Prüft die Eingabe und berechnet die Beträge. Wirft ReturnRuleError mit deutscher Meldung.
 * `shipping` ist der zu erstattende Versand (Cent), höchstens der noch nicht erstattete Rest.
 */
export function planReturn(
  input: { lines: ReturnLineInput[]; shipping: number },
  order: { shippingCost: number; items: ReturnableItem[] },
  earlier: { lines: ReturnedLine[]; shipping: number },
): { lines: (ReturnLineInput & { amount: number })[]; itemsAmount: number; shipping: number } {
  const left = remaining(order.items, earlier.lines);
  const lines = input.lines.filter((l) => l.quantity > 0);
  if (lines.length === 0) throw new ReturnRuleError("Bitte mindestens eine Position auswählen.");
  const seen = new Set<string>();
  const planned = lines.map((line) => {
    if (seen.has(line.orderItemId)) throw new ReturnRuleError("Position doppelt angegeben.");
    seen.add(line.orderItemId);
    const item = order.items.find((i) => i.id === line.orderItemId);
    const rest = left.get(line.orderItemId);
    if (!item || !rest) throw new ReturnRuleError("Position gehört nicht zu dieser Bestellung.");
    if (!Number.isInteger(line.quantity) || line.quantity > rest.quantity) {
      throw new ReturnRuleError(
        rest.quantity > 0
          ? `Von dieser Position können höchstens ${rest.quantity} Stück zurück.`
          : "Diese Position ist schon vollständig zurückgekommen.",
      );
    }
    return { ...line, amount: item.gift ? 0 : lineRefund(item, line.quantity, rest) };
  });
  const shippingLeft = order.shippingCost - earlier.shipping;
  if (!Number.isInteger(input.shipping) || input.shipping < 0 || input.shipping > shippingLeft) {
    throw new ReturnRuleError(
      `Versand: höchstens ${(Math.max(shippingLeft, 0) / 100).toFixed(2).replace(".", ",")} € erstattbar.`,
    );
  }
  return {
    lines: planned,
    itemsAmount: planned.reduce((a, l) => a + l.amount, 0),
    shipping: input.shipping,
  };
}

/** GS-00001 bzw. TEST-GS-00001 */
export function formatCreditNoteNumber(number: number, test: boolean): string {
  return `${test ? "TEST-" : ""}GS-${String(number).padStart(5, "0")}`;
}

/**
 * Daten der Gutschrift aus der korrigierten Rechnung: Verkäufer, Käufer und Bezug bleiben, die
 * Positionen sind die zurückgekommenen (Menge, Stückpreis), der Rabattanteil steht als Abschlag,
 * der erstattete Versand als Versand. Beträge positiv – die Belegart gibt die Richtung vor.
 */
export function creditNoteData(
  invoice: { displayNumber: string; issuedAt: Date; data: InvoiceData },
  lines: {
    sku: string;
    title: string;
    label: string;
    quantity: number;
    unitPrice: number;
    taxRate: number;
    amount: number;
  }[],
  shipping: number,
  refund: { status: Exclude<RefundStatus, "open" | "none">; at: Date; reason: ReturnReason },
): InvoiceData {
  const isoDate = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const goods = lines.map((l) => ({ ...l, lineTotal: l.unitPrice * l.quantity }));
  const discount = goods.reduce((a, l) => a + (l.lineTotal - l.amount), 0);
  const groups = taxGroups(
    goods.map((l) => ({ lineTotal: l.amount, taxRate: l.taxRate })),
    shipping,
  );
  const base = invoice.data;
  return {
    seller: base.seller,
    buyer: base.buyer,
    shipTo: base.shipTo,
    orderNumber: base.orderNumber,
    orderDate: base.orderDate,
    deliveryDate: base.deliveryDate,
    lines: goods.map((l) => ({
      sku: l.sku,
      title: l.title,
      label: l.label,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      lineTotal: l.lineTotal,
      taxRate: l.taxRate,
    })),
    shipping: { label: base.shipping.label, gross: shipping },
    discount: discount > 0 ? { code: base.discount?.code ?? "", gross: discount } : null,
    taxGroups: groups,
    total: {
      gross: groups.reduce((a, g) => a + g.gross, 0),
      tax: groups.reduce((a, g) => a + g.tax, 0),
      net: groups.reduce((a, g) => a + g.net, 0),
    },
    smallBusiness: base.smallBusiness,
    payment: {
      provider: base.payment.provider,
      paidAt: refund.status === "refunded" ? isoDate(refund.at) : null,
    },
    creditNote: {
      invoiceNumber: invoice.displayNumber,
      invoiceDate: isoDate(invoice.issuedAt),
      refund: refund.status,
      reason: RETURN_REASON_LABELS[refund.reason],
    },
  };
}

/** Wie der Betrag der Gutschrift beim Kunden ankommt – für PDF, E-Rechnung und Mail */
export function refundSentence(
  status: RefundStatus,
  provider: string,
  paidAt: string | null,
): string {
  const german = (d: string) => d.split("-").reverse().join(".");
  if (status === "refunded")
    return `Der Betrag wurde${paidAt ? ` am ${german(paidAt)}` : ""} über ${PROVIDER_LABELS[provider] ?? provider} erstattet.`;
  if (status === "credited") return "Der Betrag wird mit der offenen Rechnung verrechnet.";
  return "Der Betrag wird auf dein Konto überwiesen.";
}

const PROVIDER_LABELS: Record<string, string> = {
  mollie: "die gewählte Zahlart",
  paypal: "PayPal",
  stripe: "die gewählte Zahlart",
};
