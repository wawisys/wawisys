import { afterEach, describe, expect, it, vi } from "vitest";
import {
  abandonOnlineCheckout,
  createOnlineCheckout,
  DEFAULT_ONLINE_PAYMENT_URLS,
  fetchOnlinePayment,
  OnlinePaymentAuthError,
  refundOnlinePayment,
  stripeForm,
  stripeKeyMode,
  verifyOnlineAccess,
  type OnlineAccess,
} from "./online-payment.js";

/* PayPal und Stripe ohne Netz: fetch wird nachgebaut, geprüft werden Anfragen und Auswertung. */

/** Erfundene Stripe-Schlüssel, zur Laufzeit zusammengesetzt (sonst schlägt der Secret-Scan an) */
const fakeKey = (kind: "sk" | "rk" | "pk", mode: "test" | "live", rest: string) =>
  [kind, mode, rest].join("_");

const stripe: OnlineAccess = {
  provider: "stripe",
  mode: "test",
  key: fakeKey("sk", "test", "abcdefghijklmnop"),
  secret: null,
  urls: DEFAULT_ONLINE_PAYMENT_URLS,
};
const paypal: OnlineAccess = {
  provider: "paypal",
  mode: "test",
  key: "client-id-aaaaaaaaaaaaaaaaaaaa",
  secret: "secret-bbbbbbbbbbbbbbbbbbbbbbb",
  urls: DEFAULT_ONLINE_PAYMENT_URLS,
};
const ORDER = "11111111-2222-3333-4444-555555555555";

type Call = { url: string; method: string; body: string | null; headers: Record<string, string> };

function mockFetch(handler: (call: Call) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const call: Call = {
        url,
        method: init.method ?? "GET",
        body: typeof init.body === "string" ? init.body : null,
        headers: (init.headers ?? {}) as Record<string, string>,
      };
      calls.push(call);
      const { status = 200, body } = handler(call);
      return new Response(JSON.stringify(body), { status });
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("Hilfen", () => {
  it("Stripe-Formulardaten mit Klammer-Schlüsseln", () => {
    const form = stripeForm({
      mode: "payment",
      line_items: [{ quantity: 1, price_data: { currency: "eur", unit_amount: 1990 } }],
      metadata: { orderId: "x" },
      skip: undefined,
    });
    expect(form.get("line_items[0][price_data][unit_amount]")).toBe("1990");
    expect(form.get("metadata[orderId]")).toBe("x");
    expect(form.has("skip")).toBe(false);
  });

  it("Stripe-Modus aus dem Schlüssel", () => {
    expect(stripeKeyMode(fakeKey("sk", "test", "abcdefghijkl"))).toBe("test");
    expect(stripeKeyMode(fakeKey("rk", "live", "abcdefghijkl"))).toBe("live");
    expect(stripeKeyMode(fakeKey("pk", "live", "abcdefghijkl"))).toBeNull();
    expect(stripeKeyMode("sk_live_")).toBeNull();
  });
});

describe("Stripe", () => {
  it("legt eine Checkout-Sitzung an und gibt die Bezahlseite zurück", async () => {
    const calls = mockFetch(() => ({
      body: { id: "cs_test_abc123", url: "https://checkout.stripe.com/c/pay/cs_test_abc123" },
    }));
    const checkout = await createOnlineCheckout(stripe, {
      orderId: ORDER,
      number: 1042,
      total: 2490,
      shopName: "Bergkern",
      email: "k@example.org",
      returnUrl: "https://shop.example/zahlung/zurueck/t",
      cancelUrl: "https://shop.example/zahlung/zurueck/t?abbruch=1",
    });
    expect(checkout).toMatchObject({ ref: "cs_test_abc123", status: "open" });
    const body = new URLSearchParams(calls[0]!.body!);
    expect(calls[0]!.url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(body.get("line_items[0][price_data][unit_amount]")).toBe("2490");
    expect(body.get("metadata[orderId]")).toBe(ORDER);
    expect(body.get("cancel_url")).toContain("abbruch=1");
    expect(calls[0]!.headers["Idempotency-Key"]).toBe(`checkout-${ORDER}`);
  });

  it("wertet den Status aus", async () => {
    const answer = (body: object) => {
      mockFetch(() => ({ body: { metadata: { orderId: ORDER }, ...body } }));
      return fetchOnlinePayment(stripe, "cs_test_abc123");
    };
    expect((await answer({ status: "complete", payment_status: "paid" })).status).toBe("paid");
    expect((await answer({ status: "open", payment_status: "unpaid" })).status).toBe("open");
    expect((await answer({ status: "expired", payment_status: "unpaid" })).status).toBe("expired");
    // SEPA: Sitzung fertig, Zahlung noch unterwegs bzw. gescheitert
    expect(
      (
        await answer({
          status: "complete",
          payment_status: "unpaid",
          payment_intent: { status: "processing" },
        })
      ).status,
    ).toBe("open");
    expect(
      (
        await answer({
          status: "complete",
          payment_status: "unpaid",
          payment_intent: { status: "requires_payment_method" },
        })
      ).status,
    ).toBe("failed");
    expect((await answer({ status: "open" })).orderId).toBe(ORDER);
    await expect(fetchOnlinePayment(stripe, "tr_fremd")).rejects.toThrow("Ungültige ID");
  });

  it("erstattet über den Payment Intent der Sitzung", async () => {
    const calls = mockFetch((call) =>
      call.url.includes("/v1/refunds")
        ? { body: { id: "re_123" } }
        : { body: { id: "cs_test_abc123", payment_intent: "pi_123" } },
    );
    expect(await refundOnlinePayment(stripe, "cs_test_abc123", 2490, "Storno")).toBe("re_123");
    const refund = new URLSearchParams(calls[1]!.body!);
    expect(refund.get("payment_intent")).toBe("pi_123");
    expect(refund.get("amount")).toBe("2490");
  });

  it("abgebrochene Sitzung wird geschlossen; falscher Schlüssel ist ein Zugangsfehler", async () => {
    const calls = mockFetch(() => ({ body: { id: "cs_test_abc123", status: "expired" } }));
    expect(await abandonOnlineCheckout(stripe, "cs_test_abc123")).toBe(true);
    expect(calls[0]!.url).toContain("/v1/checkout/sessions/cs_test_abc123/expire");
    // Abgeschlossene Sitzung (Lastschrift läuft noch): Stripe lehnt ab → nicht stornieren
    mockFetch(() => ({
      status: 400,
      body: {
        error: { message: 'Only Checkout Sessions with a status in ["open"] can be expired.' },
      },
    }));
    expect(await abandonOnlineCheckout(stripe, "cs_test_abc123")).toBe(false);
    mockFetch(() => ({ status: 401, body: { error: { message: "Invalid API Key" } } }));
    await expect(verifyOnlineAccess(stripe)).rejects.toBeInstanceOf(OnlinePaymentAuthError);
  });
});

describe("PayPal", () => {
  const token = { body: { access_token: "A21" } };

  it("legt eine Order in der Sandbox an", async () => {
    const calls = mockFetch((call) =>
      call.url.endsWith("/v1/oauth2/token")
        ? token
        : {
            status: 201,
            body: {
              id: "5O190127TN364715T",
              status: "PAYER_ACTION_REQUIRED",
              links: [
                { rel: "self", href: "x" },
                {
                  rel: "payer-action",
                  href: "https://www.sandbox.paypal.com/checkoutnow?token=5O190127TN364715T",
                },
              ],
            },
          },
    );
    const checkout = await createOnlineCheckout(paypal, {
      orderId: ORDER,
      number: 7,
      total: 1000,
      shopName: "Bergkern",
      email: "k@example.org",
      returnUrl: "https://shop.example/r",
      cancelUrl: "https://shop.example/r?abbruch=1",
    });
    expect(checkout.ref).toBe("5O190127TN364715T");
    expect(checkout.url).toContain("sandbox.paypal.com");
    expect(calls[0]!.url).toBe("https://api-m.sandbox.paypal.com/v1/oauth2/token");
    const order = JSON.parse(calls[1]!.body!);
    expect(order.purchase_units[0]).toMatchObject({
      custom_id: ORDER,
      amount: { currency_code: "EUR", value: "10.00" },
    });
    expect(calls[1]!.headers["PayPal-Request-Id"]).toBe(`checkout-${ORDER}`);
  });

  it("zieht eine freigegebene Zahlung ein und meldet „bezahlt“", async () => {
    const unit = (captures: object[]) => [{ custom_id: ORDER, payments: { captures } }];
    const calls = mockFetch((call) => {
      if (call.url.endsWith("/v1/oauth2/token")) return token;
      if (call.url.endsWith("/capture"))
        return {
          status: 201,
          body: { status: "COMPLETED", purchase_units: unit([{ status: "COMPLETED" }]) },
        };
      return { body: { status: "APPROVED", purchase_units: unit([]) } };
    });
    const state = await fetchOnlinePayment(paypal, "5O190127TN364715T");
    expect(state).toMatchObject({ status: "paid", orderId: ORDER, raw: "COMPLETED/COMPLETED" });
    expect(calls.filter((c) => c.url.endsWith("/capture"))).toHaveLength(1);
  });

  it("ohne Freigabe offen, abgelehnt gescheitert, Live-Umgebung getrennt", async () => {
    mockFetch((call) =>
      call.url.endsWith("/v1/oauth2/token")
        ? token
        : { body: { status: "PAYER_ACTION_REQUIRED", purchase_units: [{ custom_id: ORDER }] } },
    );
    expect((await fetchOnlinePayment(paypal, "5O190127TN364715T")).status).toBe("open");
    mockFetch((call) =>
      call.url.endsWith("/v1/oauth2/token")
        ? token
        : {
            body: {
              status: "COMPLETED",
              purchase_units: [
                { custom_id: ORDER, payments: { captures: [{ status: "DECLINED" }] } },
              ],
            },
          },
    );
    expect((await fetchOnlinePayment(paypal, "5O190127TN364715T")).status).toBe("failed");
    const calls = mockFetch(() => ({ status: 401, body: { error: "invalid_client" } }));
    await expect(verifyOnlineAccess({ ...paypal, mode: "live" })).rejects.toBeInstanceOf(
      OnlinePaymentAuthError,
    );
    expect(calls[0]!.url).toBe("https://api-m.paypal.com/v1/oauth2/token");
  });

  it("erstattet über die eingezogene Zahlung", async () => {
    const calls = mockFetch((call) => {
      if (call.url.endsWith("/v1/oauth2/token")) return token;
      if (call.url.includes("/v2/payments/captures/"))
        return { status: 201, body: { id: "1JU08902781691411", status: "COMPLETED" } };
      return {
        body: {
          status: "COMPLETED",
          purchase_units: [{ payments: { captures: [{ id: "3C679366HH908993F" }] } }],
        },
      };
    });
    expect(await refundOnlinePayment(paypal, "5O190127TN364715T", 1000, "Storno 7")).toBe(
      "1JU08902781691411",
    );
    const refund = calls.find((c) => c.url.includes("/captures/3C679366HH908993F/refund"));
    expect(JSON.parse(refund!.body!).amount).toEqual({ currency_code: "EUR", value: "10.00" });
  });
});
