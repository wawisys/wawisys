"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  acceptRetentionOffer,
  addOneTimeItem,
  atBerlinDay,
  buyPrepaidBlock,
  changeBoxSelection,
  cancelFromPortal,
  changeInterval,
  changeQuantity,
  changeShippingAddress,
  getPaymentAccount,
  MANDATE_AMOUNT,
  mollieUsable,
  removeOneTimeItem,
  setMandatePayment,
  startMandateUpdate,
  swapLine,
  clientIp,
  endPortalSession,
  formatDeliveryDate,
  pauseSubscription,
  PortalError,
  requestPortalLink,
  rescheduleNextDelivery,
  skipNextDelivery,
  takeToken,
  withTenant,
  type Tx,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, shopOrigin } from "@/lib/front";
import {
  createMandatePayment,
  createMollieCustomer,
  mollieAccount,
  MollieError,
  publicWebhookUrl,
} from "@/lib/mollie";
import { isReturnPath, portalCookie, portalSession } from "@/lib/portal";

/* Kundenportal (Sprint S4): Anmeldelink anfordern, Aktionen am Abo, Abmelden. */

export interface LinkState {
  sent?: boolean;
  error?: string;
  email?: string;
}

export interface ActionState {
  error?: string;
  notice?: string;
}

const HOUR = 60 * 60_000;

async function shopFront() {
  const key = (await headers()).get("x-shop-key");
  return key ? getFront(key) : null;
}

/**
 * Anmeldelink per Mail. Antwortet immer gleich – ob es zur Adresse Abos gibt, erfährt nur, wer das
 * Postfach hat. Bremse je IP und je Adresse gegen Durchprobieren und Mail-Flut.
 */
export async function requestLinkAction(_prev: LinkState, form: FormData): Promise<LinkState> {
  const parsed = z
    .email("Bitte gib die E-Mail-Adresse deines Abos an.")
    .max(200)
    .safeParse(String(form.get("email") ?? "").trim());
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const email = parsed.data.toLowerCase();
  const front = await shopFront();
  if (!front) return { error: "Shop nicht gefunden." };
  const ip = clientIp((await headers()).get("x-real-ip"));
  const key = `portal-link:${front.shop.shopId}`;
  if (
    (ip && takeToken(`${key}:ip:${ip}`, 10, Date.now(), HOUR) !== true) ||
    takeToken(`${key}:mail:${email}`, 3, Date.now(), HOUR) !== true
  ) {
    return { error: "Zu viele Anfragen. Bitte versuche es in einer Stunde noch einmal.", email };
  }
  // Rückweg (S8): von einer Seite nur für Mitglieder zurück dorthin
  const next = String(form.get("weiter") ?? "");
  await withTenant(db, front.shop.tenantId, (tx) =>
    requestPortalLink(tx, front.shop.tenantId, email, new Date(), isReturnPath(next) ? next : null),
  );
  return { sent: true, email };
}

/** Gemeinsamer Rahmen: angemeldet? dann die Änderung in der Firma des Shops ausführen */
async function change(
  run: (tx: Tx, tenantId: string, email: string) => Promise<string>,
): Promise<ActionState> {
  const front = await shopFront();
  const session = front ? await portalSession(front) : null;
  if (!front || !session) return { error: "Bitte melde dich erneut an." };
  try {
    const notice = await withTenant(db, front.shop.tenantId, (tx) =>
      run(tx, front.shop.tenantId, session.email),
    );
    return { notice };
  } catch (error) {
    if (error instanceof PortalError) return { error: error.message };
    throw error;
  }
}

const number = (form: FormData) => Number(form.get("number"));

/** Datum aus dem Formular (JJJJ-MM-TT) zur Uhrzeit des bisherigen Termins */
function day(form: FormData, name: string, timeOf: Date): Date {
  const date = atBerlinDay(String(form.get(name) ?? ""), timeOf);
  if (!date) throw new PortalError("Bitte ein gültiges Datum wählen.");
  return date;
}

export async function skipAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return change(async (tx, tenantId, email) => {
    const next = await skipNextDelivery(tx, tenantId, email, number(form));
    return `Erledigt – die nächste Lieferung fällt aus. Weiter geht es am ${formatDeliveryDate(next)}.`;
  });
}

/** Abo-Box (S7): neu zusammenstellen – Felder `pick:<Variante>` mit der Menge */
export async function boxAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return change(async (tx, tenantId, email) => {
    const lineId = z.uuid().safeParse(form.get("lineId"));
    if (!lineId.success) throw new PortalError("Position nicht gefunden.");
    const picks = [...form.entries()]
      .filter(([key]) => key.startsWith("pick:"))
      .map(([key, value]) => ({ variantId: key.slice(5), quantity: Number(value) }))
      .filter((p) => z.uuid().safeParse(p.variantId).success && p.quantity > 0);
    const { fromNext } = await changeBoxSelection(
      tx,
      tenantId,
      email,
      number(form),
      lineId.data,
      picks,
    );
    return fromNext
      ? "Erledigt – deine Box kommt beim nächsten Mal so."
      : "Erledigt – die schon bestellte nächste Lieferung bleibt, danach gilt die neue Auswahl.";
  });
}

/** Prepaid (S7): weiteren Block kaufen */
export async function prepaidAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return change(async (tx, tenantId, email) => {
    await buyPrepaidBlock(tx, tenantId, email, number(form));
    return "Erledigt – die Lieferungen sind gekauft. Eine Bestätigung kommt per Mail.";
  });
}

export async function rescheduleAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return change(async (tx, tenantId, email) => {
    const timeOf = new Date(String(form.get("timeOf") ?? ""));
    const date = day(form, "date", Number.isNaN(timeOf.getTime()) ? new Date() : timeOf);
    await rescheduleNextDelivery(tx, tenantId, email, number(form), date);
    return `Erledigt – deine nächste Lieferung kommt am ${formatDeliveryDate(date)}.`;
  });
}

export async function pauseAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return change(async (tx, tenantId, email) => {
    const timeOf = new Date(String(form.get("timeOf") ?? ""));
    const until = day(form, "until", Number.isNaN(timeOf.getTime()) ? new Date() : timeOf);
    await pauseSubscription(tx, tenantId, email, number(form), until);
    return `Erledigt – dein Abo ist pausiert bis ${formatDeliveryDate(until)}.`;
  });
}

const address = z.object({
  name: z.string().trim().min(2, "Bitte gib einen Namen an.").max(120),
  company: z.string().trim().max(120),
  street: z.string().trim().min(3, "Bitte gib Straße und Hausnummer an.").max(120),
  street2: z.string().trim().max(120),
  postalCode: z.string().trim().min(3, "Bitte gib die Postleitzahl an.").max(12),
  city: z.string().trim().min(2, "Bitte gib den Ort an.").max(80),
});

export async function addressAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = address.safeParse(
    Object.fromEntries(
      ["name", "company", "street", "street2", "postalCode", "city"].map((k) => [
        k,
        String(form.get(k) ?? ""),
      ]),
    ),
  );
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  return change(async (tx, tenantId, email) => {
    const { fromNext } = await changeShippingAddress(tx, tenantId, email, number(form), {
      ...parsed.data,
      company: parsed.data.company || undefined,
      street2: parsed.data.street2 || undefined,
      // Versandland bleibt – ein anderes Land kann andere Versandkosten haben
      country: String(form.get("country") ?? "DE"),
    });
    return fromNext
      ? "Erledigt – die nächste Lieferung geht an die neue Adresse."
      : "Erledigt – ab der übernächsten Lieferung gilt die neue Adresse.";
  });
}

export async function cancelAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const reasonId = String(form.get("reasonId") ?? "").slice(0, 60) || null;
  const note = String(form.get("note") ?? "")
    .trim()
    .slice(0, 2000);
  return change(async (tx, tenantId, email) => {
    const { endsAfterDelivery } = await cancelFromPortal(
      tx,
      tenantId,
      email,
      number(form),
      reasonId,
      note,
    );
    return endsAfterDelivery === null
      ? "Deine Kündigung ist eingegangen. Eine Bestätigung kommt per Mail."
      : "Dein Abo ist gekündigt. Eine Eingangsbestätigung mit dem Ende des Abos kommt per Mail.";
  });
}

/** Rückhalteangebot annehmen (S6) statt zu kündigen */
export async function retentionAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const reasonId = String(form.get("reasonId") ?? "").slice(0, 60);
  const planId = z.uuid().safeParse(form.get("planId"));
  return change((tx, tenantId, email) =>
    acceptRetentionOffer(
      tx,
      tenantId,
      email,
      number(form),
      reasonId,
      planId.success ? planId.data : null,
    ),
  );
}

export async function logoutAction(): Promise<void> {
  const front = await shopFront();
  if (front) {
    const jar = await cookies();
    const name = portalCookie(front.shop.shopId);
    const session = jar.get(name)?.value;
    if (session) {
      await withTenant(db, front.shop.tenantId, (tx) => endPortalSession(tx, session));
    }
    jar.delete(name);
  }
  redirect(`${(await headers()).get("x-shop-base") ?? ""}/abo`);
}

/* ---- Schritt 2: Intervall, Menge, Tausch, Einmal-Artikel, Zahlungsart ---- */

const text = (form: FormData, name: string) => String(form.get(name) ?? "");
const uuid = z.uuid();

function id(form: FormData, name: string): string {
  const parsed = uuid.safeParse(text(form, name));
  if (!parsed.success) throw new PortalError("Bitte eine Auswahl treffen.");
  return parsed.data;
}

export async function intervalAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return change(async (tx, tenantId, email) => {
    await changeInterval(tx, tenantId, email, number(form), id(form, "planId"));
    return "Erledigt – dein Abo läuft ab der nächsten Lieferung im neuen Intervall.";
  });
}

const fromNextText = (fromNext: boolean) =>
  fromNext ? "Gilt ab der nächsten Lieferung." : "Gilt ab der übernächsten Lieferung.";

export async function quantityAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return change(async (tx, tenantId, email) => {
    const { fromNext } = await changeQuantity(
      tx,
      tenantId,
      email,
      number(form),
      id(form, "lineId"),
      Number(form.get("quantity")),
    );
    return `Erledigt – Menge geändert. ${fromNextText(fromNext)}`;
  });
}

export async function swapAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return change(async (tx, tenantId, email) => {
    const { fromNext } = await swapLine(
      tx,
      tenantId,
      email,
      number(form),
      id(form, "lineId"),
      id(form, "variantId"),
    );
    return `Erledigt – Artikel getauscht. ${fromNextText(fromNext)}`;
  });
}

export async function addOneTimeAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return change(async (tx, tenantId, email) => {
    const { fromNext } = await addOneTimeItem(
      tx,
      tenantId,
      email,
      number(form),
      id(form, "variantId"),
      Number(form.get("quantity")),
    );
    return fromNext
      ? "Erledigt – kommt mit der nächsten Lieferung."
      : "Erledigt – kommt mit der übernächsten Lieferung (die nächste ist schon bestellt).";
  });
}

export async function removeOneTimeAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return change(async (tx, tenantId, email) => {
    await removeOneTimeItem(tx, tenantId, email, number(form), id(form, "itemId"));
    return "Erledigt – der Einmal-Artikel ist entfernt.";
  });
}

/**
 * Zahlungsart ändern: Mollie-Zahlung über den Kleinstbetrag mit Mollie-Kunde anlegen und den
 * Kunden hinschicken. Zurück kommt er über /abo/zahlungsart/<Nummer>.
 */
export async function mandateAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const front = await shopFront();
  const session = front ? await portalSession(front) : null;
  if (!front || !session) return { error: "Bitte melde dich erneut an." };
  const origin = await shopOrigin();
  let url: string | null;
  try {
    url = await withTenant(db, front.shop.tenantId, async (tx) => {
      const { contract, test } = await startMandateUpdate(tx, session.email, number(form));
      const usable = mollieUsable(
        await getPaymentAccount(tx, "mollie"),
        front.shop.status === "live",
      );
      const account = usable ? await mollieAccount(tx) : null;
      if (!account) throw new PortalError("Online-Zahlung ist gerade nicht möglich.");
      const customerId =
        contract.mollieCustomerId ??
        (await createMollieCustomer(account, {
          test,
          name: contract.billingAddress.name,
          email: contract.email,
        }));
      const payment = await createMandatePayment(account, {
        test,
        customerId,
        contractNumber: contract.number,
        amount: MANDATE_AMOUNT,
        shopName: front.shop.name,
        redirectUrl: `${origin}/abo/zahlungsart/${contract.number}`,
        webhookUrl: publicWebhookUrl(origin),
      });
      await setMandatePayment(tx, contract.id, payment.id, customerId);
      return payment.checkoutUrl;
    });
  } catch (error) {
    if (error instanceof PortalError) return { error: error.message };
    if (error instanceof MollieError) {
      console.error("[abo] Zahlungsart:", error.message);
      return { error: "Mollie ist gerade nicht erreichbar. Bitte versuche es später noch einmal." };
    }
    throw error;
  }
  if (!url) return { error: "Die Zahlung konnte nicht gestartet werden." };
  redirect(url);
}
