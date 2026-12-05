import { describe, expect, it } from "vitest";
import { normalizeHost, resolveHost, resolveRequest, siteKey, targetFromKey } from "./host";

// Live liegen Shops direkt unter wawisys.com, lokal unter localhost
const BASE = "wawisys.com";
const BASE_LOCAL = "localhost";

describe("resolveHost", () => {
  it("erkennt Shop-Subdomains", () => {
    expect(resolveHost("nordfaden.wawisys.com", BASE)).toEqual({ type: "slug", slug: "nordfaden" });
    expect(resolveHost("Demo.Wawisys.com:443", BASE)).toEqual({ type: "slug", slug: "demo" });
    expect(resolveHost("demo.localhost:3101", BASE_LOCAL)).toEqual({ type: "slug", slug: "demo" });
  });

  it("behandelt alle anderen Hosts als eigene Domain", () => {
    expect(resolveHost("shop.firma.de", BASE)).toEqual({
      type: "domain",
      hostname: "shop.firma.de",
    });
    expect(resolveHost("firma.de.", BASE)).toEqual({ type: "domain", hostname: "firma.de" });
  });

  it("ordnet Basis, www, tiefe Subdomains und Unsinn keinem Shop zu", () => {
    expect(resolveHost("wawisys.com", BASE)).toBeNull();
    expect(resolveHost("www.wawisys.com", BASE)).toBeNull();
    expect(resolveHost("a.b.wawisys.com", BASE)).toBeNull();
    expect(resolveHost("localhost:3101", BASE)).toBeNull();
    expect(resolveHost("localhost:3101", BASE_LOCAL)).toBeNull();
    expect(resolveHost(null, BASE)).toBeNull();
    expect(resolveHost("evil.com/../x", BASE)).toBeNull();
    expect(resolveHost("-bad.firma.de", BASE)).toBeNull();
  });
});

describe("siteKey", () => {
  it("lässt sich verlustfrei zurückwandeln", () => {
    for (const target of [
      { type: "slug", slug: "demo" },
      { type: "domain", hostname: "shop.firma.de" },
    ] as const) {
      expect(targetFromKey(siteKey(target))).toEqual(target);
    }
  });
});

describe("normalizeHost", () => {
  it("entfernt Port und Großschreibung", () => {
    expect(normalizeHost("SHOP.Firma.DE:8080")).toBe("shop.firma.de");
  });
});

describe("resolveRequest", () => {
  it("lokal: Shop über localhost/s/<slug> (für Safari)", () => {
    expect(resolveRequest("localhost:3101", "/s/demo", BASE_LOCAL, true)).toEqual({
      key: "demo",
      pathname: "/",
      base: "/s/demo",
    });
    expect(resolveRequest("localhost:3101", "/s/demo/produkt/x", BASE_LOCAL, true)).toEqual({
      key: "demo",
      pathname: "/produkt/x",
      base: "/s/demo",
    });
    expect(resolveRequest("localhost:3101", "/", BASE_LOCAL, true)).toBeNull();
  });

  it("in Produktion gibt es die Pfad-Variante nicht", () => {
    expect(resolveRequest("localhost:3101", "/s/demo", BASE_LOCAL, false)).toBeNull();
    expect(resolveRequest("demo.wawisys.com", "/s/andere", BASE, false)).toEqual({
      key: "demo",
      pathname: "/s/andere",
      base: "",
    });
  });

  it("Subdomains funktionieren lokal weiterhin", () => {
    expect(resolveRequest("demo.localhost:3101", "/", BASE_LOCAL, true)).toEqual({
      key: "demo",
      pathname: "/",
      base: "",
    });
  });
});
