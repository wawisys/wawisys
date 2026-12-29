"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  atBerlinDay,
  cancelOrder,
  CARRIERS,
  createReturn,
  NegativeStockError,
  RETURN_REASONS,
  ReturnError,
  DunningError,
  sendDunningNotice,
  getOrder,
  InvoiceError,
  isOnlineProvider,
  markOrderPaid,
  InvoicePaymentError,
  recordInvoicePayment,
  removeInvoicePayment,
  OnlinePaymentError,
  ReminderError,
  sendPaymentReminder,
  shipOrder,
  shipPartial,
  setReturnTracking,
  ShipmentError,
  updateShipmentTracking,
  withTenant,
  type Carrier,
} from "@wawisys/db";
import { formatPrice, parsePrice } from "@wawisys/db/catalog";
import { db } from "@/lib/db";
import { issueInvoice } from "@/lib/invoices";
import { createLabel, isProviderError } from "@/lib/labels";
import { MollieRefundError, refundMolliePayment } from "@/lib/mollie";
import { ONLINE_LABEL, refundOnlineOrder } from "@/lib/online-payment";
import { refundReturn } from "@/lib/returns";
import { allowed, requirePermission } from "@/lib/session";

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

const returnTrackingSchema = z.object({
  returnCarrier: z.enum(["dhl", "gls", "hermes"], "Bitte den Dienst für die Retoure wählen."),
  returnTrackingNumber: z
    .string()
    .trim()
    .max(60, "Die Retouren-Sendungsnummer ist zu lang.")
    .regex(/^[A-Za-z0-9 -]*$/, "Die Retouren-Sendungsnummer enthält ungültige Zeichen."),
});

type ReturnInput =
  | {
      ok: true;
      value: { returnCarrier: string | null; returnTrackingNumber: string | null } | null;
    }
  | { ok: false; error: string };

/** Retouren-Sendungsnummer (nur OTTO-Bestellungen haben das Feld); null = nicht im Formular */
function parseReturn(form: FormData): ReturnInput {
  if (!form.has("returnTrackingNumber")) return { ok: true, value: null };
  const parsed = returnTrackingSchema.safeParse({
    returnCarrier: form.get("returnCarrier"),
    returnTrackingNumber: form.get("returnTrackingNumber") ?? "",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const number = parsed.data.returnTrackingNumber.replace(/\s+/g, "");
  return {
    ok: true,
    value: {
      returnCarrier: number ? parsed.data.returnCarrier : null,
      returnTrackingNumber: number || null,
    },
  };
}

export async function shipAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant, session } = await requirePermission("orders:ship");
  const parsed = shipSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const returns = parseReturn(form);
  if (!returns.ok) return { error: returns.error };
  const { id, carrier, trackingNumber } = parsed.data;
  const result = await withTenant(db, tenant.tenantId, async (tx) => {
    const shipped = await shipOrder(
      tx,
      tenant.tenantId,
      id,
      { carrier, trackingNumber: trackingNumber.replace(/\s+/g, "") || null },
      { userId: session.user.id },
    );
    // In derselben Transaktion – sonst meldet der Abgleich den Versand womöglich ohne Retoure
    if (shipped && returns.value) await setReturnTracking(tx, id, null, returns.value);
    return shipped;
  });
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
 * Teil einer Bestellung versenden (Versand ausbauen). Mengen kommen als `qty:<Positions-ID>`; ist
 * damit alles raus, ist es der normale Versand mit Rechnung.
 */
export async function shipPartialAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant, session } = await requirePermission("orders:ship");
  const lines: { orderItemId: string; quantity: number }[] = [];
  for (const [key, value] of form.entries()) {
    if (!key.startsWith("qty:")) continue;
    const orderItemId = idSchema.safeParse(key.slice(4));
    const text = String(value).trim();
    const quantity = text === "" ? 0 : Number(text);
    if (!orderItemId.success) return { error: "Diese Position gehört nicht zur Bestellung." };
    lines.push({ orderItemId: orderItemId.data, quantity });
  }
  // Etikett nur für diese Sendung (L3): Sendungsnummer und Versanddienst kommen vom Etikett
  if (form.get("withLabel") === "on") {
    const parsed = partialLabelSchema.safeParse({
      id: form.get("id"),
      optionCode: form.get("optionCode") ?? "",
      optionName: form.get("optionName") ?? "",
      weight: form.get("weight") ?? "",
    });
    if (!parsed.success) return { error: parsed.error.issues[0]!.message };
    const { id, optionCode, optionName, weight } = parsed.data;
    try {
      const made = await createLabel(tenant.tenantId, {
        orderId: id,
        optionCode,
        optionName: optionName || optionCode,
        weightGrams: weight,
        markShipped: false,
        userId: session.user.id,
        lines,
      });
      refresh(id);
      const tracking = made.label.trackingNumber ? ` (${made.label.trackingNumber})` : "";
      return {
        message: made.shipped
          ? `Etikett erstellt${tracking} – damit ist alles raus, der Kunde bekommt die Rechnung per Mail.`
          : `Etikett erstellt${tracking}, Teillieferung ${made.partial} gespeichert – der Kunde bekommt eine Mail mit dem, was noch folgt.`,
      };
    } catch (error) {
      if (error instanceof ShipmentError || isProviderError(error)) return { error: error.message };
      throw error;
    }
  }
  const parsed = shipSchema.safeParse({
    id: form.get("id"),
    carrier: form.get("carrier"),
    trackingNumber: form.get("trackingNumber") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const labelId = form.get("labelId") ? idSchema.safeParse(form.get("labelId")) : null;
  if (labelId && !labelId.success) return { error: "Etikett nicht gefunden." };
  const returns = parseReturn(form);
  if (!returns.ok) return { error: returns.error };
  const { id, carrier, trackingNumber } = parsed.data;
  try {
    const result = await withTenant(db, tenant.tenantId, async (tx) => {
      const shipped = await shipPartial(tx, tenant.tenantId, id, {
        lines,
        carrier,
        trackingNumber: trackingNumber.replace(/\s+/g, "") || null,
        userId: session.user.id,
        labelId: labelId?.data ?? null,
      });
      if (returns.value)
        await setReturnTracking(
          tx,
          id,
          shipped.status === "partial" ? shipped.shipmentId : null,
          returns.value,
        );
      return shipped;
    });
    refresh(id);
    return {
      message:
        result.status === "shipped"
          ? "Damit ist alles raus – als versendet markiert, der Kunde bekommt die Rechnung per Mail."
          : `Teillieferung ${result.number} gespeichert – der Kunde bekommt eine Mail mit dem, was noch folgt.`,
    };
  } catch (error) {
    if (error instanceof ShipmentError) return { error: error.message };
    throw error;
  }
}

const partialLabelSchema = z.object({
  id: z.uuid(),
  optionCode: z.string().trim().min(1, "Bitte eine Versandart wählen.").max(120),
  optionName: z.string().trim().max(160),
  weight: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 70_000) {
        ctx.addIssue({ code: "custom", message: "Gewicht: ganze Gramm von 1 bis 70 000." });
        return z.NEVER;
      }
      return n;
    }),
});

/** Sendungsnummer einer Teilsendung nachtragen */
export async function shipmentTrackingAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant } = await requirePermission("orders:ship");
  const parsed = shipSchema.safeParse({
    id: form.get("id"),
    carrier: form.get("carrier"),
    trackingNumber: form.get("trackingNumber") ?? "",
  });
  const shipmentId = idSchema.safeParse(form.get("shipmentId"));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  if (!shipmentId.success) return { error: "Unbekannte Sendung." };
  const returns = parseReturn(form);
  if (!returns.ok) return { error: returns.error };
  const { id, carrier, trackingNumber } = parsed.data;
  const ok = await withTenant(db, tenant.tenantId, async (tx) => {
    const updated = await updateShipmentTracking(tx, id, shipmentId.data, {
      carrier,
      trackingNumber: trackingNumber.replace(/\s+/g, "") || null,
    });
    if (updated && returns.value) await setReturnTracking(tx, id, shipmentId.data, returns.value);
    return updated;
  });
  if (!ok) return { error: "Unbekannte Sendung." };
  refresh(id);
  return { message: "Sendungsnummer gespeichert." };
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
  // Teillieferung (Versand ausbauen): ein Teil ist schon beim Kunden
  if (order.partiallyShippedAt) {
    return {
      error:
        "Ein Teil der Bestellung ist schon verschickt. Verschicke den Rest und erfasse danach eine Rücksendung für das, was zurückkommt.",
    };
  }
  // Marktplatz (Phase N): Storno und Erstattung beim Marktplatz, wawisys übernimmt sie beim Abgleich
  if (order.channel !== "shop") {
    return {
      error:
        order.channel === "amazon"
          ? "Amazon-Bestellungen stornierst du in Seller Central. wawisys übernimmt das Storno beim nächsten Abgleich und bucht den Bestand zurück."
          : order.channel === "otto"
            ? "OTTO-Bestellungen stornierst du in OTTO Partner Connect. wawisys übernimmt das Storno beim nächsten Abgleich und bucht den Bestand zurück."
            : "eBay-Bestellungen stornierst du bei eBay. wawisys übernimmt das Storno beim nächsten Abgleich und bucht den Bestand zurück.",
    };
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
 * Kauf auf Rechnung (O2): Zahlungseingang mit Datum (Kontoauszug), seit O3 auch als Teilbetrag.
 * Nicht in der Zukunft, höchstens ein Jahr zurück. Der Status bleibt – reicht die Zahlung, steht
 * „bezahlt am“. Gebucht wird zum Ende des Tages (heute: jetzt), damit eine Mahnung vom selben Tag
 * schon mitzählt.
 */
export async function invoicePaidAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant, session } = await requirePermission("orders:pay");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Bestellung nicht gefunden." };
  const amount = parsePrice(String(form.get("amount") ?? "").trim());
  if (amount === null || amount <= 0)
    return { error: "Bitte den eingegangenen Betrag eingeben, z. B. 49,90." };
  const now = new Date();
  const day = atBerlinDay(String(form.get("paidOn") ?? ""), now);
  if (!day) return { error: "Bitte das Datum des Zahlungseingangs wählen." };
  if (day.getTime() > now.getTime() + 60_000)
    return { error: "Der Zahlungseingang kann nicht in der Zukunft liegen." };
  if (day.getTime() < now.getTime() - 366 * DAY_MS)
    return { error: "Der Zahlungseingang liegt mehr als ein Jahr zurück." };
  const paidAt = new Date(Math.min(day.getTime() + DAY_MS - 1000, now.getTime()));
  try {
    const result = await withTenant(db, tenant.tenantId, (tx) =>
      recordInvoicePayment(tx, tenant.tenantId, id.data, {
        amount,
        paidAt,
        userId: session.user.id,
      }),
    );
    refresh(id.data);
    return {
      message: result.settled
        ? "Zahlung gebucht – die Rechnung ist erledigt."
        : `Teilzahlung gebucht – offen bleiben ${formatPrice(result.open)}.`,
    };
  } catch (error) {
    if (error instanceof InvoicePaymentError) return { error: error.message };
    throw error;
  }
}

/** Fehlbuchung zurücknehmen (O3); war die Rechnung damit bezahlt, ist sie wieder offen */
export async function removeInvoicePaymentAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant } = await requirePermission("orders:pay");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Zahlung nicht gefunden." };
  try {
    const result = await withTenant(db, tenant.tenantId, (tx) => removeInvoicePayment(tx, id.data));
    refresh(result.orderId);
    return {
      message: result.reopened
        ? "Zahlung zurückgenommen – die Rechnung ist wieder offen."
        : "Zahlung zurückgenommen.",
    };
  } catch (error) {
    if (error instanceof InvoicePaymentError) return { error: error.message };
    throw error;
  }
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

const returnSchema = z.object({
  id: z.uuid(),
  reason: z.enum(RETURN_REASONS, "Bitte einen Grund wählen."),
  note: z.string().trim().max(1000, "Die Notiz ist zu lang.").default(""),
  shipping: z
    .string()
    .trim()
    .default("")
    .transform((v) => v.replace(",", "."))
    .pipe(
      z
        .string()
        .regex(/^(\d{1,6}(\.\d{1,2})?)?$/, "Versand bitte als Betrag in Euro, z. B. 4,90.")
        .transform((v) => (v ? Math.round(Number(v) * 100) : 0)),
    ),
  refundNow: z.literal("on").optional(),
});

/**
 * Rücksendung erfassen (C8): Recht `orders:ship` – wer versendet, nimmt auch Rücksendungen an.
 * Mengen kommen als `qty-<Position>`, der Zustand als `restock-<Position>` („on“ = zurück ins
 * Lager). Mit „gleich erstatten“ und Recht `orders:cancel` folgt die Erstattung sofort.
 */
export async function createReturnAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const context = await requirePermission("orders:ship");
  const { tenant, session } = context;
  const parsed = returnSchema.safeParse({
    id: form.get("id"),
    reason: form.get("reason") ?? undefined,
    note: form.get("note") ?? undefined,
    shipping: form.get("shipping") ?? undefined,
    refundNow: form.get("refundNow") ?? undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const lines: { orderItemId: string; quantity: number; restock: boolean }[] = [];
  for (const [key, value] of form.entries()) {
    const match = /^qty-([0-9a-f-]{36})$/.exec(key);
    if (!match) continue;
    const quantity = Number(String(value).trim() || "0");
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100_000) {
      return { error: "Mengen bitte als ganze Zahl angeben." };
    }
    if (quantity > 0)
      lines.push({
        orderItemId: match[1]!,
        quantity,
        restock: form.get(`restock-${match[1]}`) === "on",
      });
  }
  const { id, reason, note, shipping, refundNow } = parsed.data;
  let created;
  try {
    created = await withTenant(db, tenant.tenantId, (tx) =>
      createReturn(tx, tenant.tenantId, {
        orderId: id,
        reason,
        note,
        lines,
        shipping,
        userId: session.user.id,
      }),
    );
  } catch (error) {
    if (error instanceof ReturnError) return { error: error.message };
    if (error instanceof NegativeStockError)
      return { error: "Bestand konnte nicht gebucht werden." };
    throw error;
  }
  refresh(id);
  if (created.refundStatus === "none") return { message: "Rücksendung erfasst, ohne Erstattung." };
  if (!refundNow || !allowed(context, "orders:cancel")) {
    return { message: "Rücksendung erfasst. Die Erstattung steht noch aus." };
  }
  try {
    const result = await refundReturn(tenant.tenantId, created.id, session.user.id);
    refresh(id);
    return { message: `Rücksendung erfasst. ${result.message}` };
  } catch (error) {
    if (error instanceof ReturnError)
      return { error: `Rücksendung erfasst, Erstattung gescheitert: ${error.message}` };
    throw error;
  }
}

/** Offene Erstattung einer Rücksendung ausführen (C8): Recht `orders:cancel` – Inhaber, Verwaltung */
export async function refundReturnAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant, session } = await requirePermission("orders:cancel");
  const orderId = idSchema.safeParse(form.get("orderId"));
  const returnId = idSchema.safeParse(form.get("returnId"));
  if (!orderId.success || !returnId.success) return { error: "Unbekannte Rücksendung." };
  try {
    const result = await refundReturn(tenant.tenantId, returnId.data, session.user.id);
    refresh(orderId.data);
    return { message: result.message };
  } catch (error) {
    if (error instanceof ReturnError) return { error: error.message };
    throw error;
  }
}
