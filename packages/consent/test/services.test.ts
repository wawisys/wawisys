import { describe, expect, it } from "vitest";
import {
  activeServices,
  buildConsentTags,
  ConsentConfigSchema,
  googleAdsConversion,
  googleTagIds,
  matomoEndpoints,
  needsBanner,
  parseConsentConfig,
  serviceHosts,
  toPublicConfig,
  withServices,
} from "../src";

const cfg = (integrations: Record<string, unknown>) => parseConsentConfig({ integrations });

describe("Feste Dienste (K1)", () => {
  it("ohne Kennungen: nichts aktiv, kein Banner, keine fremden Hosts", () => {
    const c = cfg({});
    expect(activeServices(c)).toEqual([]);
    expect(needsBanner(c)).toBe(false);
    expect(serviceHosts(c)).toEqual({ script: [], connect: [], img: [], frame: [] });
  });

  it("alle Dienste: Tags je Kategorie, Hosts ohne Doppelte", () => {
    const c = cfg({
      gtagIds: ["G-ABC123", "AW-987"],
      metaPixelId: "123456",
      matomoUrl: "https://shop.matomo.cloud",
      matomoSiteId: "3",
      tiktokPixelId: "CABCDEFGHIJ1234567890",
      pinterestTagId: "2612345678901",
    });
    const ids = activeServices(c).map((s) => [s.id, s.category]);
    expect(ids).toEqual([
      ["google", "statistics"],
      ["meta", "marketing"],
      ["matomo", "statistics"],
      ["tiktok", "marketing"],
      ["pinterest", "marketing"],
    ]);
    expect(needsBanner(c)).toBe(true);
    const tags = buildConsentTags(c);
    expect(tags.every((t) => t.category !== null)).toBe(true);
    expect(tags.find((t) => t.id === "wws-matomo")!.inline).toContain(
      '"https://cdn.matomo.cloud/shop.matomo.cloud/matomo.js"',
    );
    const hosts = serviceHosts(c);
    expect(hosts.script).toEqual([
      "https://www.googletagmanager.com",
      "https://connect.facebook.net",
      "https://shop.matomo.cloud",
      "https://cdn.matomo.cloud",
      "https://analytics.tiktok.com",
      "https://s.pinimg.com",
    ]);
    expect(new Set(hosts.connect).size).toBe(hosts.connect.length);
    expect(activeServices(c).find((s) => s.id === "google")!.info.name).toBe(
      "Google Analytics und Google Ads",
    );
  });

  it("ohne Container-ID ist die Tag-Manager-Kategorie egal (alte Konfigurationen bleiben gültig)", () => {
    const categories = [{ key: "necessary", title: "Notwendig", required: true }];
    expect(
      ConsentConfigSchema.safeParse({
        categories,
        integrations: { gtagCategory: "necessary", metaCategory: "necessary" },
      }).success,
    ).toBe(true);
    expect(
      ConsentConfigSchema.safeParse({
        categories,
        integrations: {
          gtagCategory: "necessary",
          metaCategory: "necessary",
          gtmId: "GTM-AB12CD3",
        },
      }).success,
    ).toBe(false);
  });

  it("Google Tag Manager: nur die Container-ID, lädt erst nach Einwilligung", () => {
    const c = cfg({ gtmId: "GTM-AB12CD3" });
    const [gtm] = activeServices(c);
    expect(gtm!.id).toBe("gtm");
    expect(gtm!.category).toBe("marketing");
    expect(needsBanner(c)).toBe(true);
    const tag = buildConsentTags(c).find((t) => t.id === "wws-gtm")!;
    expect(tag.category).toBe("marketing");
    expect(tag.inline).toContain("'dataLayer',\"GTM-AB12CD3\"");
    expect(serviceHosts(c).script).toContain("https://www.googletagmanager.com");
    // Im Präferenz-Center der gewählten Kategorie
    const marketing = withServices(c).categories.find((k) => k.key === "marketing")!;
    expect(marketing.services.map((s) => s.name)).toContain("Google Tag Manager");
    // Andere Kategorie wählbar, unbekannte abgewiesen
    expect(
      activeServices(cfg({ gtmId: "GTM-AB12CD3", gtmCategory: "statistics" }))[0]!.category,
    ).toBe("statistics");
    expect(
      ConsentConfigSchema.safeParse({ integrations: { gtmId: "GTM-AB12CD3", gtmCategory: "x" } })
        .success,
    ).toBe(false);
  });

  it("Google im Modus „advanced“ lädt ohne Kategorie – den Banner braucht es trotzdem", () => {
    const c = cfg({ gtagIds: ["G-ABC"], gtagMode: "advanced" });
    expect(buildConsentTags(c).map((t) => t.category)).toEqual([null, null]);
    expect(needsBanner(c)).toBe(true);
  });

  it("Matomo selbst betrieben: Skript und Tracker vom eigenen Server", () => {
    expect(matomoEndpoints("https://statistik.mein-shop.de/matomo")).toEqual({
      base: "https://statistik.mein-shop.de/matomo/",
      script: "https://statistik.mein-shop.de/matomo/matomo.js",
      origins: ["https://statistik.mein-shop.de"],
    });
    expect(matomoEndpoints("http://unsicher.de")).toBeNull();
    // Ohne Website-ID bleibt Matomo aus
    expect(activeServices(cfg({ matomoUrl: "https://stats.de" }))).toEqual([]);
  });

  it("Kennungen mit Code werden schon im Schema abgewiesen", () => {
    for (const integrations of [
      { tiktokPixelId: "</script><script>alert(1)" },
      { pinterestTagId: "1;alert(1)" },
      { gtmId: "GTM-1');alert(1)//" },
      { gtmId: "G-ABC123" },
      { matomoSiteId: "1')" },
      { matomoUrl: "javascript:alert(1)" },
      { matomoUrl: "https://a.de/x?y=1" },
    ]) {
      expect(ConsentConfigSchema.safeParse({ integrations }).success).toBe(false);
      // Gespeichert wird so etwas nie; beim Lesen fällt es auf die Grundeinstellung zurück
      expect(activeServices(cfg(integrations))).toEqual([]);
    }
  });

  it("aktive Dienste stehen im Präferenz-Center ihrer Kategorie – ohne Doppel", () => {
    const c = parseConsentConfig({
      integrations: { matomoUrl: "https://stats.de", matomoSiteId: "1", metaPixelId: "42" },
      categories: [
        { key: "necessary", title: "Notwendig", required: true },
        {
          key: "statistics",
          title: "Statistik",
          services: [{ name: "Matomo", provider: "Eigener Text", cookies: "_pk_id*" }],
        },
        { key: "marketing", title: "Werbung" },
      ],
    });
    const cats = withServices(c).categories;
    expect(cats.find((x) => x.key === "statistics")!.services.map((s) => s.provider)).toEqual([
      "Eigener Text",
    ]);
    expect(cats.find((x) => x.key === "marketing")!.services[0]).toMatchObject({
      name: "Meta Pixel",
      cookies: "_fbp, fr",
    });
    // Öffentliche Konfiguration (Shop) enthält sie – für Widerruf und Cookie-Details
    expect(toPublicConfig(c).categories.find((x) => x.key === "marketing")!.services).toHaveLength(
      1,
    );
  });
});

describe("Google-Ads-Conversion beim Kauf", () => {
  it("lädt die AW-ID mit, Kategorie mit ad_storage, Host für Conversions", () => {
    const c = cfg({ gtagIds: ["G-ABC123"], gtagAdsConversion: "AW-123456789/AbC-dEf_1" });
    expect(googleTagIds(c)).toEqual(["G-ABC123", "AW-123456789"]);
    expect(googleAdsConversion(c)).toEqual({
      sendTo: "AW-123456789/AbC-dEf_1",
      category: "marketing",
    });
    const google = activeServices(c).find((s) => s.id === "google")!;
    expect(JSON.stringify(google.tags)).toContain("gtag('config',\\\"AW-123456789\\\")");
    expect(google.info.name).toBe("Google Analytics und Google Ads");
    expect(serviceHosts(c).connect).toContain("https://www.googleadservices.com");
  });

  it("nur die Conversion reicht; AW-ID nicht doppelt; leer = keine", () => {
    expect(googleTagIds(cfg({ gtagAdsConversion: "AW-1/x" }))).toEqual(["AW-1"]);
    expect(googleTagIds(cfg({ gtagIds: ["AW-1"], gtagAdsConversion: "AW-1/x" }))).toEqual(["AW-1"]);
    expect(googleAdsConversion(cfg({ gtagIds: ["G-A"] }))).toBeNull();
    expect(serviceHosts(cfg({ gtagIds: ["G-A"] })).connect).not.toContain(
      "https://www.googleadservices.com",
    );
  });

  it("lehnt ein falsches Format ab", () => {
    for (const bad of ["AW-123", "G-ABC/label", "AW-12/<script>", "aw-1/x"])
      expect(
        ConsentConfigSchema.safeParse({ integrations: { gtagAdsConversion: bad } }).success,
        bad,
      ).toBe(false);
  });
});
