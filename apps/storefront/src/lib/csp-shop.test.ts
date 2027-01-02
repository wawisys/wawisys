import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ consent: vi.fn(), blocks: vi.fn() }));
vi.mock("./db", () => ({ db: {} }));
vi.mock("@wawisys/db", async (original) => ({
  ...(await original<typeof import("@wawisys/db")>()),
  findShopBySlug: async () => ({ tenantId: "t1" }),
  findShopByHostname: async () => ({ tenantId: "t1" }),
  withTenant: async (_db: unknown, _id: string, fn: (tx: unknown) => unknown) => fn({}),
  activeConsentSettings: mocks.consent,
  activeChatgptAdsSettings: async () => null,
  shopBlockOrigins: mocks.blocks,
}));

import { shopCsp } from "./csp";

const APP = "https://app.example.com";
const MATOMO = "https://stats.mein-shop.de";
const consent = (enabled: boolean) => ({
  enabled,
  integrations: { matomoUrl: MATOMO, matomoSiteId: "1" },
});
const directives = (csp: string, host: string) =>
  csp
    .split("; ")
    .filter((d) => d.includes(host))
    .map((d) => d.split(" ")[0]);

describe("CSP mit Shop-Blöcken von Apps (F3)", () => {
  beforeEach(() => {
    mocks.blocks.mockResolvedValue([APP]);
  });

  it("öffnet den Rahmen auch ohne oder mit ausgeschaltetem Cookie-Banner, sonst nichts", async () => {
    mocks.consent.mockResolvedValue(null);
    expect(directives(await shopCsp("ohne"), APP)).toEqual(["frame-src"]);
    mocks.consent.mockResolvedValue(consent(false));
    const off = await shopCsp("aus");
    expect(directives(off, APP)).toEqual(["frame-src"]);
    expect(directives(off, MATOMO)).toEqual([]);
  });

  it("kommt zu den Diensten des Banners dazu", async () => {
    mocks.consent.mockResolvedValue(consent(true));
    const csp = await shopCsp("an");
    expect(directives(csp, APP)).toEqual(["frame-src"]);
    expect(directives(csp, MATOMO)).toContain("script-src");
  });

  it("ohne sichtbaren Block bleibt der Host zu", async () => {
    mocks.consent.mockResolvedValue(null);
    mocks.blocks.mockResolvedValue([]);
    expect(await shopCsp("leer")).not.toContain(APP);
  });
});
