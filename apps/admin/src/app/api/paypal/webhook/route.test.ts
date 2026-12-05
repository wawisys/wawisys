import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Frage 3 der Sicherheitsprüfung (26.10.2026): Lässt sich der PayPal-Webhook fälschen?
 * Ohne gültige Signatur passiert nichts; mit Signatur zählt nur die Abo-Kennung – den Stand holt
 * syncByPaypalId bei PayPal, der Inhalt der Meldung (z. B. „ACTIVE“) wird nie übernommen.
 */
const verify = vi.fn();
const sync = vi.fn();
vi.mock("@/lib/env", () => ({ env: { PAYPAL_MODE: "sandbox" } }));
vi.mock("@/lib/paypal", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/paypal")>()),
  paypalWebhookConfigured: () => true,
  verifyPaypalWebhook: (...args: unknown[]) => verify(...args),
}));
vi.mock("@/lib/billing", () => ({ syncByPaypalId: (id: string) => sync(id) }));

const { POST } = await import("./route");

const event = {
  event_type: "BILLING.SUBSCRIPTION.ACTIVATED",
  resource: { id: "I-FREMD", status: "ACTIVE", custom_id: "fremde-firma" },
};
const post = (body: unknown) =>
  POST(
    new Request("https://app.wawisys.com/api/paypal/webhook", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  verify.mockReset();
  sync.mockReset();
});

describe("PayPal-Webhook", () => {
  it("ohne gültige Signatur: 400, kein Abgleich", async () => {
    verify.mockResolvedValue(false);
    expect((await post(event)).status).toBe(400);
    expect(sync).not.toHaveBeenCalled();
  });

  it("mit Signatur: nur Abgleich der Kennung, der Inhalt der Meldung zählt nicht", async () => {
    verify.mockResolvedValue(true);
    expect((await post(event)).status).toBe(200);
    expect(sync).toHaveBeenCalledWith("I-FREMD");
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("kaputtes JSON: 400", async () => {
    const res = await POST(
      new Request("https://app.wawisys.com/api/paypal/webhook", { method: "POST", body: "{" }),
    );
    expect(res.status).toBe(400);
    expect(verify).not.toHaveBeenCalled();
  });
});
