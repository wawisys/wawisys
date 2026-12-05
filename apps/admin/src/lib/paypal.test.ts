import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Feste Werte statt der echten Umgebung – kein Aufruf verlässt den Test
vi.mock("./env", () => ({
  env: {
    PAYPAL_MODE: "sandbox",
    PAYPAL_CLIENT_ID: "id",
    PAYPAL_CLIENT_SECRET: "secret",
    PAYPAL_PLAN_MONTHLY: "P-MONAT",
    PAYPAL_PLAN_YEARLY: "P-JAHR",
    PAYPAL_WEBHOOK_ID: "WH-1",
  },
}));

const {
  cancelPaypalSubscription,
  createPaypalSubscription,
  forgetPaypalToken,
  getPaypalSubscription,
  lastPaymentReversed,
  paypalBase,
  resolveSubscriptionId,
  subscriptionIdFromEvent,
  verifyPaypalWebhook,
} = await import("./paypal");

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];

function respond(handler: (url: string, init: RequestInit) => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith("/v1/oauth2/token")) {
        return Response.json({ access_token: "T", expires_in: 32400 });
      }
      return handler(url, init);
    }),
  );
}

beforeEach(() => {
  calls = [];
  forgetPaypalToken();
});
afterEach(() => vi.unstubAllGlobals());

describe("PayPal", () => {
  it("ohne Angabe die Sandbox", () => {
    expect(paypalBase()).toBe("https://api-m.sandbox.paypal.com");
  });

  it("Abschluss: Jahresplan, Nettobetrag, Firma und Idempotenzschlüssel", async () => {
    respond(() =>
      Response.json({
        id: "I-1",
        status: "APPROVAL_PENDING",
        links: [{ rel: "approve", href: "https://sandbox.paypal.com/approve" }],
      }),
    );
    const result = await createPaypalSubscription({
      subscriptionId: "abo-1",
      tenantId: "firma-1",
      billing: "yearly",
      netCents: 10000,
      returnUrl: "https://app/zurueck",
      cancelUrl: "https://app/abbruch",
    });
    expect(result).toEqual({ paypalId: "I-1", approveUrl: "https://sandbox.paypal.com/approve" });
    const create = calls.find((c) => c.url.endsWith("/v1/billing/subscriptions"))!;
    const body = JSON.parse(String(create.init.body));
    expect(body.plan_id).toBe("P-JAHR");
    expect(body.custom_id).toBe("firma-1");
    expect(body.plan.billing_cycles[0].pricing_scheme.fixed_price).toEqual({
      value: "100.00",
      currency_code: "EUR",
    });
    expect((create.init.headers as Record<string, string>)["paypal-request-id"]).toBe("abo-1");
  });

  it("liest nur Status, Firma und nächsten Termin", async () => {
    respond(() =>
      Response.json({
        id: "I-1",
        status: "ACTIVE",
        custom_id: "firma-1",
        subscriber: { name: { given_name: "Geheim" } },
        billing_info: { next_billing_time: "2027-10-26T10:00:00Z" },
      }),
    );
    const sub = await getPaypalSubscription("I-1");
    expect(sub).toEqual({
      id: "I-1",
      status: "ACTIVE",
      tenantId: "firma-1",
      nextBilling: new Date("2027-10-26T10:00:00Z"),
    });
  });

  it("schon gekündigt (422) ist kein Fehler, anderes schon", async () => {
    respond(() => new Response(null, { status: 422 }));
    await expect(cancelPaypalSubscription("I-1", "Test")).resolves.toBeUndefined();
    respond(() => new Response(null, { status: 500 }));
    await expect(cancelPaypalSubscription("I-1", "Test")).rejects.toThrow("500");
  });

  it("Webhook ohne Signatur-Header wird nicht geprüft, sondern abgewiesen", async () => {
    respond(() => Response.json({ verification_status: "SUCCESS" }));
    expect(await verifyPaypalWebhook(new Headers(), {})).toBe(false);
    const headers = new Headers({
      "paypal-auth-algo": "a",
      "paypal-cert-url": "c",
      "paypal-transmission-id": "t",
      "paypal-transmission-sig": "s",
      "paypal-transmission-time": "z",
    });
    expect(await verifyPaypalWebhook(headers, { id: "E" })).toBe(true);
    const body = JSON.parse(String(calls.at(-1)!.init.body));
    expect(body.webhook_id).toBe("WH-1");
  });

  it("Abo-Kennung aus Abo- und Zahlungsereignissen", () => {
    expect(
      subscriptionIdFromEvent({
        event_type: "BILLING.SUBSCRIPTION.ACTIVATED",
        resource: { id: "I-1" },
      }),
    ).toBe("I-1");
    expect(
      subscriptionIdFromEvent({
        event_type: "PAYMENT.SALE.COMPLETED",
        resource: { id: "SALE", billing_agreement_id: "I-2" },
      }),
    ).toBe("I-2");
    expect(
      subscriptionIdFromEvent({ event_type: "CHECKOUT.ORDER.APPROVED", resource: {} }),
    ).toBeNull();
    expect(subscriptionIdFromEvent("kaputt")).toBeNull();
  });

  it("Rückbuchung: zählt die neueste Zahlung, nicht eine ältere", async () => {
    respond(() =>
      Response.json({
        transactions: [
          { status: "COMPLETED", time: "2026-11-26T10:00:00Z" },
          { status: "REVERSED", time: "2026-10-26T10:00:00Z" },
        ],
      }),
    );
    expect(await lastPaymentReversed("I-1", new Date("2026-10-01"))).toBe(false);
    respond(() =>
      Response.json({
        transactions: [
          { status: "COMPLETED", time: "2026-10-26T10:00:00Z" },
          { status: "REFUNDED", time: "2026-11-26T10:00:00Z" },
        ],
      }),
    );
    expect(await lastPaymentReversed("I-1", new Date("2026-10-01"))).toBe(true);
    respond(() => Response.json({}));
    expect(await lastPaymentReversed("I-1", new Date("2026-10-01"))).toBeNull();
  });

  it("Erstattung nennt nur die Zahlung – das Abo kommt von PayPal", async () => {
    respond((url) =>
      url.includes("/v1/payments/sale/SALE123")
        ? Response.json({ billing_agreement_id: "I-9" })
        : new Response(null, { status: 404 }),
    );
    expect(
      await resolveSubscriptionId({
        event_type: "PAYMENT.SALE.REFUNDED",
        resource: { id: "REFUND1", sale_id: "SALE123" },
      }),
    ).toBe("I-9");
    // Unsinnige Kennung wird nicht nachgefragt
    expect(
      await resolveSubscriptionId({
        event_type: "PAYMENT.SALE.REVERSED",
        resource: { sale_id: "../../v1/x" },
      }),
    ).toBeNull();
  });
});
