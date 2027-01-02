import { describe, expect, it } from "vitest";
import {
  APP_SCOPES,
  customAppProblem,
  eventScope,
  installationEvents,
  type CustomAppInput,
} from "./custom-app-rules.js";
import { WEBHOOK_EVENTS, type WebhookEvent } from "./queries/webhooks.js";

const base: CustomAppInput = {
  name: "Kasse",
  redirectUrl: "https://example.com/cb",
  privacyUrl: null,
  scopes: ["products:read"],
  webhookUrl: null,
  webhookEvents: [],
  pageUrl: null,
  blockUrl: null,
};

describe("Eigene Apps: Regeln (F1)", () => {
  it("jedes Ereignis gehört zu einem Recht, das Apps anfordern können", () => {
    for (const e of Object.keys(WEBHOOK_EVENTS) as WebhookEvent[])
      expect(Object.hasOwn(APP_SCOPES, eventScope(e)), e).toBe(true);
  });

  it("Kundendaten nur mit Webhook-Adresse und Datenschutzerklärung", () => {
    expect(customAppProblem(base)).toBeNull();
    const personal = { ...base, scopes: ["customers:read" as const] };
    expect(customAppProblem(personal)).toMatch(/Webhook-Adresse/);
    const webhookUrl = "https://example.com/hook";
    expect(customAppProblem({ ...personal, webhookUrl })).toMatch(/Datenschutz/);
    expect(
      customAppProblem({ ...personal, webhookUrl, privacyUrl: "https://example.com/d" }),
    ).toBeNull();
  });

  it("Ereignisse brauchen Adresse und Recht", () => {
    const app = { ...base, webhookEvents: ["order.created" as const] };
    expect(customAppProblem(app)).toMatch(/Webhook-Adresse/);
    expect(customAppProblem({ ...app, webhookUrl: "https://example.com/h" })).toMatch(
      /Bestellungen lesen/,
    );
    expect(customAppProblem({ ...base, scopes: [] })).toMatch(/Mindestens eine/);
  });

  it("meldet nur, wofür die Rechte reichen, und immer die Löschungen", () => {
    expect(installationEvents(["product.updated", "order.paid"], ["products:read"])).toEqual([
      "product.updated",
      "app.uninstalled",
    ]);
    expect(installationEvents([], ["orders:read"])).toEqual(["customer.redact", "app.uninstalled"]);
  });
});
