"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  atBerlinDay,
  cancelOrder,
  CARRIERS,
  DunningError,
  sendDunningNotice,
  getOrder,
  InvoiceError,
  isOnlineProvider,
  markOrderPaid,
  OnlinePaymentError,
  ReminderError,
  sendPaymentReminder,
  shipOrder,
  withTenant,
  type Carrier,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { issueInvoice } from "@/lib/invoices";
import { MollieRefundError, refundMolliePayment } from "@/lib/mollie";
import { ONLINE_LABEL, refundOnlineOrder } from "@/lib/online-payment";
import { requirePermission } from "@/lib/session";

export interface OrderActionState {
  error?: string;
  message?: string;
}

const idSchema = z.uuid();

function refresh(id: string) {
  revalidatePath(`/bestellungen/${id}`);
  revalidatePath("/bestellungen");
  revalidatePath("/bestellungen/offene-posten");
  revalidatePath("/");
}

export async function markPaidAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("orders:pay");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => markOrderPaid(tx, tenant.tenantId, id.data));
  refresh(id.data);
}

const shipSchema = z.object({
  id: z.uuid(),
  carrier: z.enum(
    Object.keys(CARRIERS) as [Carrier, ...Carrier[]],
    "Bitte einen Versanddienst wählen.",
  ),
  trackingNumber: z
    .string()
    .trim()
    .max(60, "Die Sendungsnummer ist zu lang.")
    .regex(/^[A-Za-z0-9 -]*$/, "Die Sendungsnummer enthält ungültige Zeichen."),
});

export async function shipAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant } = await requirePermission("orders:ship");
  const parsed = shipSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { id, carrier, trackingNumber } = parsed.data;
  const result = await withTenant(db, tenant.tenantId, (tx) =>
    shipOrder(tx, tenant.tenantId, id, {
      carrier,
      trackingNumber: trackingNumber.replace(/\s+/g, "") || null,
    }),
  );
  if (!result) return { error: "Nur bezahlte Bestellungen lassen sich versenden." };
  refresh(id);
  return {
    message:
      result === "shipped"
        ? "Als versendet markiert – der Kunde bekommt eine Mail."
        : "Sendungsnummer gespeichert.",
  };
}

/**
 * Storno. Bei bezahlter Mollie-, PayPal- oder Stripe-Bestellung zuerst dort erstatten – lehnt der
 * Anbieter ab, bleibt die Bestellung unverändert. Recht `orders:cancel`: Inhaber und Verwaltung (Len, 26.10.).
 */
export async function cancelAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant } = await requirePermission("orders:cancel");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Unbekannte Bestellung." };
  const order = await withTenant(db, tenant.tenantId, (tx) => getOrder(tx, id.data));
  if (!order || !["new", "paid"].includes(order.status)) {
    return { error: "Diese Bestellung lässt sich nicht mehr stornieren." };
  }
  let refundRef: string | null = null;
  if (order.status === "paid" && order.paymentProvider === "mollie" && order.paymentRef) {
    try {
      refundRef = await withTenant(db, tenant.tenantId, (tx) =>
        refundMolliePayment(tx, {
          ref: order.paymentRef!,
          total: order.total,
          number: order.number,
          test: order.test,
        }),
      );
    } catch (error) {
      if (error instanceof MollieRefundError) return { error: error.message };
      throw error;
    }
  }
  if (order.status === "paid" && isOnlineProvider(order.paymentProvider) && order.paymentRef) {
    try {
      refundRef = await withTenant(db, tenant.tenantId, (tx) => refundOnlineOrder(tx, order));
    } catch (error) {
      if (error instanceof OnlinePaymentError) return { error: error.message };
      throw error;
    }
  }
  const done = await withTenant(db, tenant.tenantId, (tx) =>
    cancelOrder(tx, tenant.tenantId, id.data, { refundRef, notifyCustomer: true }),
  );
  if (!done) {
    // Sehr selten: Status hat sich parallel geändert, nachdem Mollie schon erstattet hat
    console.error(`[bestellungen] Storno ${order.number} nach Erstattung ${refundRef} gescheitert`);
    return { error: "Die Bestellung wurde inzwischen geändert. Bitte Seite neu laden." };
  }
  refresh(id.data);
  return {
    message: refundRef
      ? `Storniert. ${isOnlineProvider(order.paymentProvider) ? ONLINE_LABEL[order.paymentProvider] : "Mollie"} erstattet den Betrag, der Bestand ist zurückgebucht.`
      : order.status === "paid"
        ? "Storniert, Bestand zurückgebucht. Bitte den Betrag selbst zurücküberweisen."
        : "Storniert, Bestand zurückgebucht.",
  };
}

/** Rechnung nachholen, z. B. nachdem das Firmenprofil ergänzt wurde */
export async function createInvoiceAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant } = await requirePermission(["orders:ship", "orders:pay"]);
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Unbekannte Bestellung." };
  try {
    const { invoice } = await issueInvoice(tenant.tenantId, id.data);
    refresh(id.data);
    return { message: `Rechnung ${invoice.displayNumber} erstellt.` };
  } catch (error) {
    if (error instanceof InvoiceError) return { error: error.message };
    throw error;
  }
}

/** Zahlungserinnerung von Hand (Vorkasse, offen) – die nächste Stufe bzw. deren Wiederholung */
export async function remindPaymentAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant } = await requirePermission("orders:pay");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Bestellung nicht gefunden." };
  try {
    const { last } = await withTenant(db, tenant.tenantId, (tx) =>
      sendPaymentReminder(tx, tenant.tenantId, id.data),
    );
    refresh(id.data);
    return {
      message: last
        ? "Letzte Zahlungserinnerung ist unterwegs – mit dem Termin für das Storno."
        : "Zahlungserinnerung ist unterwegs.",
    };
  } catch (error) {
    if (error instanceof ReminderError) return { error: error.message };
    throw error;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Kauf auf Rechnung (O2): Zahlungseingang mit Datum (Kontoauszug). Nicht in der Zukunft, höchstens
 * ein Jahr zurück. Der Status bleibt – nur „bezahlt am“.
 */
export async function invoicePaidAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant } = await requirePermission("orders:pay");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Bestellung nicht gefunden." };
  const now = new Date();
  const paidAt = atBerlinDay(String(form.get("paidOn") ?? ""), now);
  if (!paidAt) return { error: "Bitte das Datum des Zahlungseingangs wählen." };
  if (paidAt.getTime() > now.getTime() + 60_000)
    return { error: "Der Zahlungseingang kann nicht in der Zukunft liegen." };
  if (paidAt.getTime() < now.getTime() - 366 * DAY_MS)
    return { error: "Der Zahlungseingang liegt mehr als ein Jahr zurück." };
  const done = await withTenant(db, tenant.tenantId, (tx) =>
    markOrderPaid(tx, tenant.tenantId, id.data, paidAt),
  );
  if (!done) return { error: "Diese Rechnung ist schon bezahlt oder storniert." };
  refresh(id.data);
  return { message: "Zahlung gebucht – die Rechnung ist erledigt." };
}

/** Mahnung von Hand (O2): die nächste Stufe mit PDF per Mail */
export async function dunningAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant } = await requirePermission("orders:pay");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Bestellung nicht gefunden." };
  try {
    const notice = await withTenant(db, tenant.tenantId, (tx) =>
      sendDunningNotice(tx, tenant.tenantId, id.data),
    );
    refresh(id.data);
    return {
      message: `${notice.label} ist unterwegs – neue Frist bis ${notice.deadline.split("-").reverse().join(".")}.`,
    };
  } catch (error) {
    if (error instanceof DunningError) return { error: error.message };
    throw error;
  }
}
