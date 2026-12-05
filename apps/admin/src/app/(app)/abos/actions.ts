"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parsePrice } from "@wawisys/db/catalog";
import {
  atBerlinDay,
  cancelByMerchant,
  changeInterval,
  changeQuantity,
  changeShippingAddress,
  decideCancellation,
  pauseIndefinitely,
  pauseSubscription,
  PortalError,
  renewNow,
  rescheduleNextDelivery,
  resendSubscriptionConfirmation,
  resumeSubscription,
  schema,
  setLinePrice,
  skipNextDelivery,
  swapLine,
  withTenant,
  eq,
  type Actor,
  type Tx,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission, type TenantContext } from "@/lib/session";
import type { Notice } from "./notices";

/*
 * Aktionen am Abo im Admin (Sprint S5). Was auch der Kunde kann, läuft über die Funktionen des
 * Kundenportals als „Händler“ – ohne Kundengrenzen, mit Verlauf und Mail an den Kunden.
 */

export interface AboActionState {
  error?: string;
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

function uuid(form: FormData, name: string): string {
  const parsed = z.uuid().safeParse(text(form, name));
  if (!parsed.success) throw new PortalError("Bitte eine Auswahl treffen.");
  return parsed.data;
}

type Contract = typeof schema.subscriptionContracts.$inferSelect;

/**
 * Rahmen: Abo laden, Änderung in der Firma ausführen, mit Hinweis zurück zur Detailseite. Das Recht
 * prüft jede Aktion selbst vorher (subscriptions:write) – der Test server-actions.test.ts achtet
 * darauf.
 */
async function act(
  { tenant, session }: TenantContext,
  form: FormData,
  run: (
    tx: Tx,
    tenantId: string,
    contract: Contract,
    actor: Actor,
    userId: string,
  ) => Promise<Notice>,
): Promise<AboActionState> {
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Abo nicht gefunden." };
  const actor: Actor = { by: "merchant", userId: session.user.id };
  let redirectTo: string;
  try {
    const notice = await withTenant(db, tenant.tenantId, async (tx) => {
      const [contract] = await tx
        .select()
        .from(schema.subscriptionContracts)
        .where(eq(schema.subscriptionContracts.id, id.data));
      if (!contract) throw new PortalError("Abo nicht gefunden.");
      return run(tx, tenant.tenantId, contract, actor, session.user.id);
    });
    revalidatePath("/abos");
    // Erfolg oben auf der Seite: Der Bereich der Aktion verschwindet oft (pausieren → fortsetzen)
    redirectTo = `/abos/${id.data}?hinweis=${notice}`;
  } catch (error) {
    if (error instanceof PortalError) return { error: error.message };
    throw error;
  }
  redirect(redirectTo);
}

/** Datum aus dem Formular (JJJJ-MM-TT) zur Uhrzeit des bisherigen Termins */
function day(form: FormData, name: string, timeOf: Date | null): Date {
  const date = atBerlinDay(text(form, name), timeOf ?? new Date());
  if (!date) throw new PortalError("Bitte ein gültiges Datum wählen.");
  return date;
}

export async function skipAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  return act(context, form, async (tx, tenantId, c, actor) => {
    await skipNextDelivery(tx, tenantId, c.email, c.number, new Date(), actor);
    return "skipped";
  });
}

export async function rescheduleAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  return act(context, form, async (tx, tenantId, c, actor) => {
    const date = day(form, "date", c.nextAt);
    await rescheduleNextDelivery(tx, tenantId, c.email, c.number, date, new Date(), actor);
    return "rescheduled";
  });
}

export async function pauseAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  return act(context, form, async (tx, tenantId, c, actor, userId) => {
    if (text(form, "until") === "") {
      await pauseIndefinitely(tx, tenantId, c.id, userId);
      return "pausedIndefinitely";
    }
    const until = day(form, "until", c.nextAt);
    await pauseSubscription(tx, tenantId, c.email, c.number, until, new Date(), actor);
    return "paused";
  });
}

export async function resumeAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  return act(context, form, async (tx, tenantId, c, _actor, userId) => {
    await resumeSubscription(tx, tenantId, c.id, userId, day(form, "date", c.nextAt));
    return "resumed";
  });
}

export async function intervalAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  return act(context, form, async (tx, tenantId, c, actor) => {
    await changeInterval(tx, tenantId, c.email, c.number, uuid(form, "planId"), new Date(), actor);
    return "interval";
  });
}

export async function quantityAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  return act(context, form, async (tx, tenantId, c, actor) => {
    const { fromNext } = await changeQuantity(
      tx,
      tenantId,
      c.email,
      c.number,
      uuid(form, "lineId"),
      Number(form.get("quantity")),
      new Date(),
      actor,
    );
    return fromNext ? "quantity" : "quantityLater";
  });
}

export async function swapAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  return act(context, form, async (tx, tenantId, c, actor) => {
    const { fromNext } = await swapLine(
      tx,
      tenantId,
      c.email,
      c.number,
      uuid(form, "lineId"),
      uuid(form, "variantId"),
      new Date(),
      actor,
    );
    return fromNext ? "swapped" : "swappedLater";
  });
}

const address = z.object({
  name: z.string().trim().min(2, "Bitte einen Namen angeben.").max(120),
  company: z.string().trim().max(120),
  street: z.string().trim().min(3, "Bitte Straße und Hausnummer angeben.").max(120),
  street2: z.string().trim().max(120),
  postalCode: z.string().trim().min(3, "Bitte die Postleitzahl angeben.").max(12),
  city: z.string().trim().min(2, "Bitte den Ort angeben.").max(80),
  country: z
    .string()
    .trim()
    .regex(/^[A-Z]{2}$/, "Bitte das Land als Kürzel angeben, z. B. DE."),
});

export async function addressAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  const parsed = address.safeParse(
    Object.fromEntries(
      ["name", "company", "street", "street2", "postalCode", "city", "country"].map((k) => [
        k,
        text(form, k),
      ]),
    ),
  );
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  return act(context, form, async (tx, tenantId, c, actor) => {
    const { fromNext } = await changeShippingAddress(
      tx,
      tenantId,
      c.email,
      c.number,
      {
        ...parsed.data,
        company: parsed.data.company || undefined,
        street2: parsed.data.street2 || undefined,
      },
      new Date(),
      actor,
    );
    return fromNext ? "address" : "addressLater";
  });
}

export async function cancelAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  const mode = text(form, "mode") === "now" ? "now" : "next";
  return act(context, form, async (tx, tenantId, c, _actor, userId) => {
    await cancelByMerchant(tx, tenantId, c.id, userId, mode, text(form, "reason").slice(0, 2000));
    return "cancelled";
  });
}

export async function decideAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  const decision = text(form, "decision") === "accepted" ? "accepted" : "rejected";
  return act(context, form, async (tx, tenantId, _c, _actor, userId) => {
    await decideCancellation(
      tx,
      tenantId,
      uuid(form, "cancellationId"),
      userId,
      decision,
      text(form, "note").slice(0, 2000),
    );
    return decision;
  });
}

export async function renewNowAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  return act(context, form, async (tx, tenantId, c, _actor, userId) => {
    const result = await renewNow(tx, tenantId, c.id, userId);
    if (result.charges.length > 0) return "renewedCharge";
    if (result.invoices.length > 0) return "renewedInvoice";
    if (result.skipped > 0 || result.waiting > 0) return "renewedStock";
    return "renewedNone";
  });
}

export async function resendAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  return act(context, form, async (tx, tenantId, c, _actor, userId) => {
    await resendSubscriptionConfirmation(tx, tenantId, c.id, userId);
    return "resent";
  });
}

export async function priceAction(_prev: AboActionState, form: FormData) {
  const context = await requirePermission("subscriptions:write");
  const price = parsePrice(text(form, "price"));
  if (price === null) return { error: "Bitte einen Preis wie 12,90 eingeben." };
  return act(context, form, async (tx, tenantId, c, _actor, userId) => {
    const outcome = await setLinePrice(tx, tenantId, c.id, uuid(form, "lineId"), price, userId);
    return outcome === "lowered"
      ? "priceLowered"
      : outcome === "announced"
        ? "priceAnnounced"
        : "priceUnchanged";
  });
}
