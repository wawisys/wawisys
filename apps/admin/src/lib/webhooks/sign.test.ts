import { describe, expect, it } from "vitest";
import { newWebhookSecret, signatureHeader, verifySignature } from "./sign";

describe("Webhook-Signatur", () => {
  const secret = newWebhookSecret();
  const body = JSON.stringify({ type: "stock.changed" });

  it("prüft gültige Signaturen", () => {
    expect(secret.startsWith("whsec_")).toBe(true);
    expect(verifySignature(secret, body, signatureHeader(secret, body))).toBe(true);
  });

  it("lehnt veränderten Inhalt, falsches Geheimnis und alte Zeitstempel ab", () => {
    const header = signatureHeader(secret, body);
    expect(verifySignature(secret, body + " ", header)).toBe(false);
    expect(verifySignature(newWebhookSecret(), body, header)).toBe(false);
    const old = signatureHeader(secret, body, Math.floor(Date.now() / 1000) - 3600);
    expect(verifySignature(secret, body, old)).toBe(false);
  });
});
