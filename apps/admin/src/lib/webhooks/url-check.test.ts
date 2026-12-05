import { describe, expect, it } from "vitest";
import { checkWebhookUrl, isBlockedIp } from "./url-check";

describe("isBlockedIp", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    // Schreibweisen, die new URL() aus [::ffff:127.0.0.1] macht, und andere Verpackungen
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
    "::7f00:1",
    "64:ff9b::a9fe:a9fe",
    "2002:7f00:1::",
    "febf::1",
    "fec0::1",
    "2001:db8::1",
    "192.0.2.10",
    "255.255.255.255",
    "fe80::1%eth0",
    "kein-ip",
  ])("%s ist gesperrt", (ip) => expect(isBlockedIp(ip)).toBe(true));
  it.each([
    "8.8.8.8",
    "45.144.186.31",
    "2a00:1450:4001:80b::200e",
    "::ffff:808:808",
    "64:ff9b::808:808",
  ])("%s ist erlaubt", (ip) => expect(isBlockedIp(ip)).toBe(false));
});

describe("checkWebhookUrl", () => {
  it("verlangt https und öffentliche Ziele", async () => {
    await expect(checkWebhookUrl("http://example.com/hook")).rejects.toThrow(/https/);
    await expect(checkWebhookUrl("https://127.0.0.1/hook")).rejects.toThrow(/Interne/);
    await expect(checkWebhookUrl("https://[::1]/hook")).rejects.toThrow(/Interne/);
    await expect(checkWebhookUrl("https://[::ffff:127.0.0.1]/hook")).rejects.toThrow(/Interne/);
    await expect(checkWebhookUrl("https://user:pw@example.com/")).rejects.toThrow(/Zugangsdaten/);
    await expect(checkWebhookUrl("kein url")).rejects.toThrow(/gültige/);
  });

  it("lokal sind http und private Ziele erlaubt", async () => {
    expect((await checkWebhookUrl("http://localhost:4000/hook", { allowPrivate: true })).port).toBe(
      "4000",
    );
  });
});
