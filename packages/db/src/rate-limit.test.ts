import { describe, expect, it } from "vitest";
import { clientIp, takeToken } from "./rate-limit.js";

describe("takeToken", () => {
  it("erlaubt bis zum Limit, dann Wartezeit, nach einer Minute wieder", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect(takeToken("k", 3, t0 + i)).toBe(true);
    expect(takeToken("k", 3, t0 + 30_000)).toBe(30);
    expect(takeToken("k", 3, t0 + 60_000)).toBe(true);
    expect(takeToken("anderer", 3, t0 + 30_000)).toBe(true);
  });
});

describe("takeToken mit eigenem Fenster", () => {
  it("zählt im angegebenen Zeitraum", () => {
    const t0 = 5_000_000;
    expect(takeToken("lang", 1, t0, 15 * 60_000)).toBe(true);
    expect(takeToken("lang", 1, t0 + 60_000, 15 * 60_000)).toBe(14 * 60);
    expect(takeToken("lang", 1, t0 + 15 * 60_000, 15 * 60_000)).toBe(true);
  });

  it("viele neue Schlüssel setzen eine laufende Sperre nicht zurück", () => {
    const t0 = 9_000_000;
    takeToken("opfer@example.com", 1, t0, 15 * 60_000);
    expect(takeToken("opfer@example.com", 1, t0 + 1, 15 * 60_000)).not.toBe(true);
    // Flut nach dem Eintrag des Opfers: verdrängt würde nur, was älter ist
    for (let i = 0; i < 1000; i++) takeToken(`flut-${i}@example.com`, 1, t0 + 2, 15 * 60_000);
    expect(takeToken("opfer@example.com", 1, t0 + 3, 15 * 60_000)).not.toBe(true);
  });
});

describe("clientIp", () => {
  it("nimmt X-Real-IP, nur gültige Adressen", () => {
    expect(clientIp("203.0.113.9")).toBe("203.0.113.9");
    expect(clientIp(" 2001:db8::1 ")).toBe("2001:db8::1");
    expect(clientIp("1.1.1.1, 203.0.113.9")).toBeNull();
    expect(clientIp("kein-ip")).toBeNull();
    expect(clientIp(null)).toBeNull();
  });
});
