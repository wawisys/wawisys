import { describe, expect, it } from "vitest";
import type { ResolvedShop } from "@wawisys/db";
import type { HostTarget } from "./host";
import { tlsAllowed } from "./tls-check";

const shop = { id: "s1" } as unknown as ResolvedShop;
const lookup = async (t: HostTarget) =>
  (t.type === "slug" && t.slug === "nordfaden") ||
  (t.type === "domain" && t.hostname === "shop.nordfaden.example")
    ? shop
    : null;

describe("tlsAllowed", () => {
  it("erlaubt Subdomains bestehender Shops und verifizierte Domains", async () => {
    expect(await tlsAllowed("nordfaden.shops.example", "shops.example", lookup)).toBe(true);
    expect(await tlsAllowed("SHOP.nordfaden.example", "shops.example", lookup)).toBe(true);
  });
  it("lehnt Unbekanntes, die Basisdomain und Unsinn ab", async () => {
    expect(await tlsAllowed("fremd.shops.example", "shops.example", lookup)).toBe(false);
    expect(await tlsAllowed("irgendwas.example", "shops.example", lookup)).toBe(false);
    expect(await tlsAllowed("shops.example", "shops.example", lookup)).toBe(false);
    expect(await tlsAllowed("www.shops.example", "shops.example", lookup)).toBe(false);
    expect(await tlsAllowed(null, "shops.example", lookup)).toBe(false);
    expect(await tlsAllowed("a b", "shops.example", lookup)).toBe(false);
  });
});
