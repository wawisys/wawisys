"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  applyPaymentStatus,
  clientIp,
  createOnlineCheckout,
  isOnlineProvider,
  getCart,
  MANDATE_AMOUNT,
  markOrderPaid,
  OrderError,
  placeOrder,
  recordConversionTouch,
  setOrderPayment,
  takeToken,
  withTenant,
  type Address,
} from "@wawisys/db";
import { cartCookieName } from "@/lib/cart";
import { conversionTouch } from "@/lib/chatgpt-ads";
import { db } from "@/lib/db";
import { getFront, shopOrigin } from "@/lib/front";
import {
  createMollieCustomer,
  createMolliePayment,
  mollieAccount,
  publicWebhookUrl,
} from "@/lib/mollie";
import { onlineAccount } from "@/lib/online-payment";
import { paymentMethods } from "@/lib/payment";
import { memberSession } from "@/lib/portal";

export interface CheckoutState {
  error: string | null;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
}

const HOUR = 60 * 60_000;

const text = (max: number) => z.string().trim().max(max);
const required = (max: number, message: string) => text(max).min(1, message);

const addressFields = (prefix: string) => ({
  [`${prefix}Name`]: required(120, "Bitte gib einen Namen an."),
  [`${prefix}Company`]: text(120),
  [`${prefix}Street`]: required(120, "Bitte gib Straße und Hausnummer an."),
  [`${prefix}Street2`]: text(120),
  [`${prefix}PostalCode`]: required(12, "Bitte gib die Postleitzahl an."),
  [`${prefix}City`]: required(80, "Bitte gib den Ort an."),
  [`${prefix}Country`]: z.string().regex(/^[A-Z]{2}$/, "Bitte wähle ein Land."),
});

const base = z.object({
  email: z.email("Bitte gib eine gültige E-Mail-Adresse an.").max(200),
  phone: text(40),
  note: text(1000),
  payment: z.string().min(1, "Bitte wähle eine Zahlart."),
  separateBilling: z.string().optional(),
  gift: z.string().optional(),
  giftEmail: z
    .union([z.literal(""), z.email("Bitte gib eine gültige E-Mail-Adresse an.").max(200)])
    .optional(),
  giftMessage: text(500).optional(),
  digitalConsent: z.string().optional(),
  reviewConsent: z.string().optional(),
  ...addressFields("ship"),
});
const withBilling = base.extend(addressFields("bill"));

function toAddress(data: Record<string, string | undefined>, prefix: string): Address {
  const v = (k: string) => data[`${prefix}${k}`] || undefined;
  return {
    name: v("Name")!,
    company: v("Company"),
    street: v("Street")!,
    street2: v("Street2"),
    postalCode: v("PostalCode")!,
    city: v("City")!,
    country: v("Country")!,
  };
}

/** Bestellung abschicken. Shop und Korb kommen aus Header und Cookie, nie aus dem Formular. */
export async function placeOrderAction(
  _prev: CheckoutState,
  form: FormData,
): Promise<CheckoutState> {
  const values = Object.fromEntries(
    [...form.entries()].filter((e): e is [string, string] => typeof e[1] === "string"),
  );
  const schema = values.separateBilling ? withBilling : base;
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Bitte prüfe die markierten Felder.", fieldErrors, values };
  }
  const data = parsed.data as Record<string, string | undefined>;

  const h = await headers();
  const key = h.get("x-shop-key");
  const front = key ? await getFront(key) : null;
  if (!front) return { error: "Shop nicht gefunden.", values };
  // Bremse gegen Skripte, die Bestand per Vorkasse blockieren oder Bestellmails an fremde
  // Adressen schicken: je Shop 5 Bestellungen pro Stunde und Adresse, 10 je Absender-IP
  const shopKey = `checkout:${front.shop.shopId}`;
  const ip = clientIp(h.get("x-real-ip"));
  const byMail = takeToken(`${shopKey}:mail:${data.email!.toLowerCase()}`, 5, Date.now(), HOUR);
  const byIp = ip ? takeToken(`${shopKey}:ip:${ip}`, 10, Date.now(), HOUR) : true;
  if (byMail !== true || byIp !== true) {
    return {
      error: "Zu viele Bestellungen in kurzer Zeit. Bitte versuche es später noch einmal.",
      values,
    };
  }
  const jar = await cookies();
  const cookie = cartCookieName(front.shop.shopId);
  const cartId = jar.get(cookie)?.value;
  if (!cartId || !/^[0-9a-f-]{36}$/.test(cartId)) {
    return { error: "Dein Warenkorb ist leer.", values };
  }
  const tenantId = front.shop.tenantId;
  // Mitglied (S8): placeOrder prüft selbst, ob die Anmeldung zur Bestell-Adresse passt
  const session = await memberSession(front);
  const cart = await withTenant(db, tenantId, (tx) =>
    getCart(tx, cartId, front.shop.shopId, session?.membership ?? null),
  );
  // Abo im Korb: nur Zahlarten, die Verlängerungen tragen (Mandat oder Rechnungsmodus)
  const subscription = Boolean(cart?.lines.some((l) => l.plan));
  const methods = await paymentMethods(front, {
    subscription,
    invoiceEmail: session?.email ?? null,
  });
  if (!methods.some((m) => m.id === data.payment)) {
    return {
      error: subscription
        ? "Mit dieser Zahlart können wir kein Abo abschließen."
        : "Diese Zahlart ist nicht verfügbar.",
      values,
    };
  }

  const shippingAddress = toAddress(data, "ship");
  const billingAddress = data.separateBilling ? toAddress(data, "bill") : shippingAddress;
  // Geschenk-Abo (S7): Lieferadresse ist die der beschenkten Person
  const giftInfo = data.gift
    ? {
        recipientEmail: data.giftEmail?.toLowerCase() || null,
        message: data.giftMessage ?? "",
        from: billingAddress.name,
      }
    : null;
  const online = data.payment === "mollie" || isOnlineProvider(data.payment!);
  // App „ChatGPT Ads“: Einwilligung und Klick-Referenz für die Conversions API (nur echte Bestellungen)
  const touch =
    front.shop.status === "live"
      ? conversionTouch(front, jar, h, `${await shopOrigin()}/kasse`)
      : null;
  let order: Awaited<ReturnType<typeof placeOrder>>;
  try {
    order = await withTenant(db, tenantId, async (tx) => {
      const placed = await placeOrder(tx, {
        tenantId,
        shopId: front.shop.shopId,
        cartId,
        email: data.email!,
        phone: data.phone || null,
        billingAddress,
        shippingAddress,
        giftInfo,
        paymentProvider: data.payment!,
        note: data.note ?? "",
        // Shops im Entwurf nehmen nur Testbestellungen an (ENTSCHEIDUNGEN.md, Punkt 16)
        test: front.shop.status !== "live",
        smallBusiness: front.smallBusiness,
        awaitPayment: online,
        allowSubscriptions: subscription,
        sessionEmail: session?.email ?? null,
        digitalConsent: Boolean(data.digitalConsent),
        reviewConsent: Boolean(data.reviewConsent),
      });
      if (touch) await recordConversionTouch(tx, tenantId, placed.id, touch);
      return placed;
    });
  } catch (error) {
    if (error instanceof OrderError) return { error: error.message, values };
    throw error;
  }
  jar.delete(cookie);
  const basePath = h.get("x-shop-base") ?? "";
  if (!online) {
    // Gratis-Probezeit ohne Versandkosten (S7): nichts zu überweisen – gleich bezahlt
    if (order.total === 0)
      await withTenant(db, tenantId, (tx) => markOrderPaid(tx, tenantId, order.id));
    redirect(`${basePath}/bestellung/${order.statusToken}`);
  }

  // Rabattcode deckt alles (P2): nichts abzubuchen, ohne Abo auch kein Mandat nötig
  if (order.total === 0 && !subscription) {
    await withTenant(db, tenantId, (tx) => applyPaymentStatus(tx, tenantId, order.id, "paid"));
    redirect(`${basePath}/bestellung/${order.statusToken}`);
  }

  const origin = await shopOrigin();
  const payment = data.payment!;
  // PayPal oder Stripe: Zahlung beim Anbieter anlegen, Kunde dorthin; scheitert das, wie bei Mollie
  if (isOnlineProvider(payment)) {
    let url: string | null = null;
    try {
      const access = await withTenant(db, tenantId, (tx) => onlineAccount(tx, payment));
      if (!access) throw new Error(`${payment} nicht eingerichtet`);
      const back = `${origin}/zahlung/zurueck/${order.statusToken}`;
      const checkout = await createOnlineCheckout(access, {
        orderId: order.id,
        number: order.number,
        total: order.total,
        shopName: front.shop.name,
        email: order.email,
        returnUrl: back,
        cancelUrl: `${back}?abbruch=1`,
      });
      await withTenant(db, tenantId, (tx) =>
        setOrderPayment(tx, order.id, { ref: checkout.ref, status: checkout.status }),
      );
      url = checkout.url;
    } catch (error) {
      console.error(
        `[kasse] ${payment}-Zahlung fehlgeschlagen:`,
        error instanceof Error ? error.message : error,
      );
    }
    if (!url) {
      await withTenant(db, tenantId, (tx) => applyPaymentStatus(tx, tenantId, order.id, "failed"));
      redirect(`${basePath}/zahlung/zurueck/${order.statusToken}`);
    }
    redirect(url);
  }

  // Zahlung bei Mollie anlegen und den Kunden hinschicken. Scheitert das, wird die Bestellung
  // storniert (Bestand frei) und der Korb wiederhergestellt – die Rückkehrseite erledigt beides.
  let checkoutUrl: string | null = null;
  try {
    const account = await withTenant(db, tenantId, (tx) => mollieAccount(tx));
    if (!account) throw new Error("Mollie nicht eingerichtet");
    // Abo: erste Zahlung über einen Mollie-Kunden, damit ein Mandat für Verlängerungen entsteht
    const customerId = subscription
      ? await createMollieCustomer(account, {
          test: order.test,
          name: order.billingAddress.name,
          email: order.email,
        })
      : null;
    const payment = await createMolliePayment(account, {
      customerId,
      test: order.test,
      orderId: order.id,
      number: order.number,
      // Gratis-Probezeit (S7): 0,01 € für das Mandat, wird nach der Zahlung erstattet
      total: order.total === 0 ? MANDATE_AMOUNT : order.total,
      shopName: front.shop.name,
      redirectUrl: `${origin}/zahlung/zurueck/${order.statusToken}`,
      webhookUrl: publicWebhookUrl(origin),
    });
    await withTenant(db, tenantId, (tx) =>
      setOrderPayment(tx, order.id, { ref: payment.id, status: payment.status }),
    );
    checkoutUrl = payment.checkoutUrl;
  } catch (error) {
    console.error(
      "[kasse] Mollie-Zahlung fehlgeschlagen:",
      error instanceof Error ? error.message : error,
    );
  }
  if (!checkoutUrl) {
    await withTenant(db, tenantId, (tx) => applyPaymentStatus(tx, tenantId, order.id, "failed"));
    redirect(`${basePath}/zahlung/zurueck/${order.statusToken}`);
  }
  redirect(checkoutUrl);
}
