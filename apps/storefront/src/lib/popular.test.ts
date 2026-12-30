import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));
const { fromSameHost, isBot } = await import("./popular");

describe("Beliebt zählen", () => {
  it("nur Aufrufe von derselben Adresse", () => {
    expect(fromSameHost("https://shop.de/alle", "shop.de")).toBe(true);
    expect(fromSameHost("https://google.com/", "shop.de")).toBe(false);
    expect(fromSameHost(null, "shop.de")).toBe(false);
    expect(fromSameHost("quatsch", "shop.de")).toBe(false);
  });
  it("keine Bots", () => {
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBot(null)).toBe(true);
    expect(isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1")).toBe(
      false,
    );
  });
});
