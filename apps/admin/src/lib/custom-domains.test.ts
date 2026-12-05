import { describe, expect, it } from "vitest";
import { checkDns, type DnsLookup } from "./custom-domains";

const fake = (txt: Record<string, string[]>, a: Record<string, string[]>): DnsLookup => ({
  txt: async (name) => txt[name] ?? [],
  a: async (name) => a[name] ?? [],
});

describe("DNS-Prüfung eigener Domains", () => {
  it("braucht Token und A-Record auf den Ingress", async () => {
    const ok = await checkDns(
      "shop.firma.de",
      "wawisys-abc",
      fake(
        { "_wawisys-verify.shop.firma.de": ["wawisys-abc"] },
        { "shop.firma.de": ["45.144.186.31"] },
      ),
      "45.144.186.31",
    );
    expect(ok).toEqual({ tokenFound: true, pointsToUs: true, addresses: ["45.144.186.31"] });
  });

  it("erkennt falsches Ziel, fremdes Token und gemischte A-Records", async () => {
    const wrong = await checkDns(
      "shop.firma.de",
      "wawisys-abc",
      fake(
        { "_wawisys-verify.shop.firma.de": ["wawisys-xyz"] },
        { "shop.firma.de": ["45.144.186.31", "1.2.3.4"] },
      ),
      "45.144.186.31",
    );
    expect([wrong.tokenFound, wrong.pointsToUs]).toEqual([false, false]);
    const none = await checkDns("shop.firma.de", "t", fake({}, {}), "45.144.186.31");
    expect([none.tokenFound, none.pointsToUs]).toEqual([false, false]);
  });
});
