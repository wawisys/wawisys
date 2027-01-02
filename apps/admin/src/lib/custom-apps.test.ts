import { describe, expect, it } from "vitest";
import {
  callbackUrl,
  installUrl,
  readConnectRequest,
  readCustomApp,
  validRedirectUrl,
} from "./custom-apps";

const form = (values: Record<string, string | string[]>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values))
    for (const v of [value].flat()) data.append(name, v);
  return data;
};
const CLIENT = "wwc_abcdefghijklmnopqrstuvwx";

describe("Eigene Apps: Adressen und Eingaben (F1)", () => {
  it("Weiterleitung nur https, lokal auch http", () => {
    expect(validRedirectUrl("https://example.com/cb?x=1")).toBe(true);
    expect(validRedirectUrl("http://localhost:4000/cb")).toBe(true);
    for (const bad of [
      "http://example.com/cb",
      "javascript:alert(1)",
      "https://user:pw@example.com",
      "https://example.com/#x",
      "https",
    ])
      expect(validRedirectUrl(bad), bad).toBe(false);
  });

  it("liest das Formular, unbekannte Rechte und Ereignisse fallen weg", () => {
    const values = {
      name: " Kasse ",
      redirectUrl: "https://example.com/cb",
      scopes: ["products:read", "orders:write", "shop:design", "quatsch"],
      events: ["product.updated", "customer.redact"],
    };
    expect(readCustomApp(form(values))).toEqual({
      name: "Kasse",
      redirectUrl: "https://example.com/cb",
      privacyUrl: null,
      webhookUrl: null,
      pageUrl: null,
      blockUrl: null,
      scopes: ["products:read"],
      webhookEvents: ["product.updated"],
    });
    expect(readCustomApp(form({ ...values, name: "Kas\u202ese" }))).toHaveProperty("error");
    expect(readCustomApp(form({ ...values, privacyUrl: "javascript:alert(1)" }))).toHaveProperty(
      "error",
    );
  });

  it("Anfrage: nur gültige Client-ID, PKCE nur mit S256", () => {
    expect(readConnectRequest({ client_id: CLIENT, state: "a" })).toEqual({
      client_id: CLIENT,
      state: "a",
    });
    expect(readConnectRequest({ client_id: "andere" })).toBeNull();
    const code_challenge = "c".repeat(43);
    expect(readConnectRequest({ client_id: CLIENT, code_challenge })).toBeNull();
    expect(
      readConnectRequest({ client_id: CLIENT, code_challenge, code_challenge_method: "S256" }),
    ).not.toBeNull();
    expect(readConnectRequest({ client_id: CLIENT, response_type: "token" })).toBeNull();
  });

  it("baut Installationslink und Rückweg, state bleibt unverändert", () => {
    expect(installUrl("https://app.wawisys.com", CLIENT)).toBe(
      `https://app.wawisys.com/app-verbinden?client_id=${CLIENT}`,
    );
    expect(callbackUrl("https://example.com/cb?x=1", { code: "wwac_1" }, "a&b=c")).toBe(
      "https://example.com/cb?x=1&code=wwac_1&state=a%26b%3Dc",
    );
    expect(callbackUrl("https://example.com/cb", { error: "access_denied" }, undefined)).toBe(
      "https://example.com/cb?error=access_denied",
    );
  });
});
