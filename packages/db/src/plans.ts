/*
 * Tarife von wawisys (Len, 26.10.2026; ENTSCHEIDUNGEN.md, Punkte 32 und 33). Eine Liste für alles:
 * Website (Preise, FAQ, Schema.org), Admin (Einstellungen → Abo-Tarif) und die Abschlüsse bei PayPal. Ohne
 * Datenbank, damit auch die statische Website sie nutzen kann. Beträge in Cent, netto – PayPal
 * schlägt die Umsatzsteuer beim Einzug auf.
 */

export type PlanId = "start" | "shop" | "team";
export type Billing = "monthly" | "yearly";

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyCents: number;
  yearlyCents: number;
  features: string[];
  popular?: boolean;
}

export const VAT_PERCENT = 19;

/** Frist nach einer fehlgeschlagenen Zahlung, danach wird der Shop geschlossen (Len, 26.10.) */
export const PAYMENT_GRACE_DAYS = 30;

export const PLANS: Plan[] = [
  {
    id: "start",
    name: "Start",
    tagline: "Für den Einstieg",
    monthlyCents: 190,
    yearlyCents: 1000,
    features: [
      "Bis 20 Bestellungen pro Monat",
      "Bis 50 Artikel",
      "Eigene Domain inklusive",
      "1 Nutzer",
      "Lager, Rechnungen, Zahlung über Mollie",
      "Umzug von Shopify, WooCommerce & Co.",
    ],
  },
  {
    id: "shop",
    name: "Shop",
    tagline: "Für laufende Shops",
    monthlyCents: 1290,
    yearlyCents: 10000,
    popular: true,
    features: [
      "Unbegrenzte Bestellungen und Artikel",
      "Eigene Domain inklusive",
      "2 Nutzer",
      "API & Webhooks",
      "Rollen und Rechte",
      "Claude-Anbindung (optional)",
      "Kein wawisys-Hinweis im Shop",
    ],
  },
  {
    id: "team",
    name: "Team",
    tagline: "Für Teams mit Arbeitsteilung",
    monthlyCents: 2990,
    yearlyCents: 25000,
    features: [
      "Alles aus Shop",
      "Bis 5 Nutzer",
      "Rollen und Rechte pro Nutzer",
      "Priorisierter Support",
    ],
  },
];

/**
 * Was ein Tarif erlaubt (Sprint T2). null = unbegrenzt. Bestellungen über der Grenze laufen
 * weiter (Zusage auf der Website), Artikel und Nutzer darüber werden abgelehnt.
 */
export interface PlanLimits {
  ordersPerMonth: number | null;
  products: number | null;
  users: number;
  /** REST-API, API-Schlüssel und Webhooks */
  api: boolean;
  /** Claude-Anbindung (MCP) */
  claude: boolean;
  /** Hinweis „Shop mit wawisys“ in der Fußzeile des Shops */
  badge: boolean;
  /** Erweiterte Gestaltung: Theme v3, Übernahme aus Figma/Claude, Zusatz-CSS (ENTSCHEIDUNGEN 43) */
  design: boolean;
}

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  start: {
    ordersPerMonth: 20,
    products: 50,
    users: 1,
    api: false,
    claude: false,
    badge: true,
    design: false,
  },
  shop: {
    ordersPerMonth: null,
    products: null,
    users: 2,
    api: true,
    claude: true,
    badge: false,
    design: true,
  },
  team: {
    ordersPerMonth: null,
    products: null,
    users: 5,
    api: true,
    claude: true,
    badge: false,
    design: true,
  },
};

/** Demo und nordfaden (Tarif „intern“): ohne Grenzen, ohne Hinweis */
export const INTERNAL_LIMITS: PlanLimits = {
  ordersPerMonth: null,
  products: null,
  users: 1000,
  api: true,
  claude: true,
  badge: false,
  design: true,
};

const RANK: Record<PlanId, number> = { start: 0, shop: 1, team: 2 };

/**
 * Wechsel von einem Abo zu einem anderen: Upgrade gilt sofort (der Rest des alten wird anteilig
 * erstattet), Downgrade zum Ende des bezahlten Zeitraums (Len, 27.10.). Höherer Tarif oder
 * gleicher Tarif von monatlich auf jährlich ist ein Upgrade.
 */
export function changeKind(
  from: { plan: PlanId; billing: Billing },
  to: { plan: PlanId; billing: Billing },
): "upgrade" | "downgrade" | "same" {
  if (from.plan === to.plan && from.billing === to.billing) return "same";
  if (RANK[to.plan] !== RANK[from.plan]) {
    return RANK[to.plan] > RANK[from.plan] ? "upgrade" : "downgrade";
  }
  return to.billing === "yearly" ? "upgrade" : "downgrade";
}

/**
 * Erstattung beim Upgrade: der nicht genutzte Anteil der letzten Zahlung, abgerundet auf Cent.
 * paidAt = Tag der letzten Zahlung, paidUntil = nächste Abbuchung.
 */
export function refundCents(grossPaid: number, paidAt: Date, paidUntil: Date, now: Date): number {
  const period = paidUntil.getTime() - paidAt.getTime();
  if (period <= 0 || grossPaid <= 0) return 0;
  const left = Math.min(Math.max(paidUntil.getTime() - now.getTime(), 0), period);
  return Math.floor((grossPaid * left) / period);
}

export const BILLING_LABELS: Record<Billing, string> = { monthly: "monatlich", yearly: "jährlich" };

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && PLANS.some((p) => p.id === value);
}

export function isBilling(value: unknown): value is Billing {
  return value === "monthly" || value === "yearly";
}

export function planOf(id: PlanId): Plan {
  return PLANS.find((p) => p.id === id)!;
}

/** Nettobetrag eines Abschlusses in Cent */
export function netCents(plan: PlanId, billing: Billing): number {
  const p = planOf(plan);
  return billing === "yearly" ? p.yearlyCents : p.monthlyCents;
}

/** Bruttobetrag (netto + USt), kaufmännisch auf Cent gerundet – so zieht PayPal ein */
export function grossCents(plan: PlanId, billing: Billing): number {
  return Math.round((netCents(plan, billing) * (100 + VAT_PERCENT)) / 100);
}

/** Betrag im Format der PayPal-API: „12.90“ */
export function paypalAmount(cents: number): string {
  return (cents / 100).toFixed(2);
}
