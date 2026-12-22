import {
  getInvoiceSettings,
  getPaymentAccount,
  invoiceCustomer,
  getSubscriptionSettings,
  mollieUsable,
  onlineUsable,
  withTenant,
} from "@wawisys/db";
import { db } from "./db";
import type { Front } from "./front";

/*
 * Zahlarten im Shop. Vorkasse braucht nur eine IBAN im Firmenprofil, Mollie einen Schlüssel unter
 * Einstellungen → Zahlung. Shops im Entwurf nehmen nur Testbestellungen an – dazu passt nur ein
 * Mollie-Testschlüssel; geöffnete Shops nur ein Live-Schlüssel (kein „bezahlt“ ohne echtes Geld).
 * Mit Mollie Connect gilt eine Verbindung für beides: Testzahlungen immer, echte erst, wenn Mollie
 * das Konto freigeschaltet hat (mollieUsable). PayPal und Stripe (eigene Zugangsdaten des Händlers)
 * ebenso: Testzugang im Entwurf, Live-Zugang im geöffneten Shop – für Abos noch nicht.
 */

export type PaymentMethodId = "mollie" | "paypal" | "stripe" | "prepayment" | "invoice";

export interface PaymentMethod {
  id: PaymentMethodId;
  label: string;
  description: string;
}

/**
 * Mit Abo im Korb nur, was Verlängerungen tragen kann: Mollie mit Mandat (Abbuchung) und
 * Vorkasse nur, wenn der Händler den Rechnungsmodus eingeschaltet hat (docs/ABOS.md).
 */
export async function paymentMethods(
  front: Front,
  /** `invoiceEmail`: angemeldete Adresse – Kauf auf Rechnung (O2) nur für freigegebene Kunden */
  options: { subscription?: boolean; invoiceEmail?: string | null } = {},
): Promise<PaymentMethod[]> {
  const methods: PaymentMethod[] = [];
  const { mollie, paypal, stripe, settings, invoice } = await withTenant(
    db,
    front.shop.tenantId,
    async (tx) => ({
      mollie: await getPaymentAccount(tx, "mollie"),
      paypal: await getPaymentAccount(tx, "paypal"),
      stripe: await getPaymentAccount(tx, "stripe"),
      settings: await getSubscriptionSettings(tx),
      invoice:
        options.invoiceEmail && !options.subscription
          ? await invoiceCustomer(tx, options.invoiceEmail)
          : null,
    }),
  );
  // Freigegebener Kunde (O2): Rechnung zuerst – dafür hat er sich angemeldet
  if (invoice && front.company?.iban) {
    methods.push({
      id: "invoice",
      label: "Kauf auf Rechnung",
      description:
        invoice.paymentTermDays > 0
          ? `Die Rechnung kommt mit der Lieferung – zahlbar innerhalb von ${invoice.paymentTermDays} Tagen.`
          : "Die Rechnung kommt mit der Lieferung – zahlbar sofort nach Erhalt.",
    });
  }
  const live = front.shop.status === "live";
  if (mollieUsable(mollie, live)) {
    methods.push({
      id: "mollie",
      label: "Online bezahlen",
      description: options.subscription
        ? "Kreditkarte, PayPal oder SEPA-Lastschrift über Mollie. Damit erlaubst du die Abbuchung der folgenden Lieferungen."
        : "Kreditkarte, PayPal, Apple Pay und mehr – du wirst sicher zu Mollie weitergeleitet.",
    });
  }
  // Abos brauchen ein Mandat für Verlängerungen – das gibt es bisher nur über Mollie
  if (!options.subscription && onlineUsable(paypal, live)) {
    methods.push({
      id: "paypal",
      label: "PayPal",
      description: "Mit deinem PayPal-Konto – du wirst sicher zu PayPal weitergeleitet.",
    });
  }
  if (!options.subscription && onlineUsable(stripe, live)) {
    methods.push({
      id: "stripe",
      label: "Kreditkarte",
      description: "Karte, Apple Pay oder Google Pay – du wirst sicher zu Stripe weitergeleitet.",
    });
  }
  if (front.company?.iban && (!options.subscription || settings.invoiceMode)) {
    methods.push({
      id: "prepayment",
      label: "Vorkasse per Überweisung",
      description: options.subscription
        ? "Du bekommst unsere Bankverbindung nach der Bestellung und zu jeder weiteren Lieferung eine Rechnung."
        : "Du bekommst unsere Bankverbindung nach der Bestellung. Wir versenden, sobald das Geld da ist.",
    });
  }
  return methods;
}

/** „DE89370400440532013000“ → „DE89 3704 0044 0532 0130 00“ */
export function formatIban(iban: string): string {
  return iban
    .replace(/\s+/g, "")
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

/** Bietet der Shop Kauf auf Rechnung an (O2)? Dann zeigt die Kasse den Weg zur Anmeldung. */
export async function offersInvoice(front: Front): Promise<boolean> {
  if (!front.company?.iban) return false;
  const settings = await withTenant(db, front.shop.tenantId, (tx) => getInvoiceSettings(tx));
  return settings.enabled;
}
