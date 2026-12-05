import { describe, expect, it, vi } from "vitest";

let realIp: string | null = null;
vi.mock("next/headers", () => ({
  headers: async () => new Headers(realIp ? { "x-real-ip": realIp } : {}),
}));
const { checkAuthLimit } = await import("./auth-limit");

describe("checkAuthLimit", () => {
  it("Passwort: 10 Versuche je Adresse, dann Sperre – auch mit wechselnder IP", async () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) {
      realIp = `198.51.100.${i}`;
      expect(await checkAuthLimit("sign-in", "opfer@example.com", t0 + i)).toBeNull();
    }
    realIp = "198.51.100.200";
    expect(await checkAuthLimit("sign-in", "opfer@example.com", t0 + 20)).toMatch(
      /Zu viele Versuche/,
    );
    // Andere Adresse ist unberührt
    expect(await checkAuthLimit("sign-in", "andere@example.com", t0 + 21)).toBeNull();
    // Nach 15 Minuten wieder frei
    expect(await checkAuthLimit("sign-in", "opfer@example.com", t0 + 15 * 60_000)).toBeNull();
  });

  it("viele Adressen von einer IP: die IP-Bremse greift", async () => {
    const t0 = 50_000_000;
    realIp = "203.0.113.7";
    for (let i = 0; i < 10; i++) {
      expect(await checkAuthLimit("magic-link", `x${i}@example.com`, t0 + i)).toBeNull();
    }
    expect(await checkAuthLimit("magic-link", "x99@example.com", t0 + 20)).toMatch(/Minuten/);
  });

  it("ohne X-Real-IP (lokal): nur das Limit je Adresse", async () => {
    const t0 = 90_000_000;
    realIp = null;
    for (let i = 0; i < 40; i++) {
      expect(await checkAuthLimit("magic-link", `y${i}@example.com`, t0 + i)).toBeNull();
    }
  });

  it("Passwort vergessen: 3 Mails je Adresse in 15 Minuten", async () => {
    const t0 = 90_000_000;
    realIp = null;
    for (let i = 0; i < 3; i++)
      expect(await checkAuthLimit("password-reset", "kunde@example.com", t0 + i)).toBeNull();
    expect(await checkAuthLimit("password-reset", "kunde@example.com", t0 + 10)).toMatch(
      /Zu viele Versuche/,
    );
    // Eigener Zähler: der Anmeldelink für dieselbe Adresse geht weiter
    expect(await checkAuthLimit("magic-link", "kunde@example.com", t0 + 11)).toBeNull();
  });
});
