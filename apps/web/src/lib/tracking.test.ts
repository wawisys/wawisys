import { describe, expect, it } from "vitest";
import { matomoSnippet, trackingConsent, trackingCsp, trackingSettings } from "./tracking";
import { contentSecurityPolicy } from "./tracking-env";

describe("Tracking auf wawisys.com", () => {
  it("ohne Kennungen: aus – kein Banner, keine fremden Hosts", () => {
    const t = trackingSettings({});
    expect(trackingConsent(t)).toBeNull();
    expect(trackingCsp(t)).toEqual({ script: [], connect: [], img: [] });
  });

  it("nimmt nur gültige Kennungen", () => {
    const t = trackingSettings({
      MATOMO_URL: "javascript:alert(1)",
      MATOMO_SITE_ID: "1",
      GOOGLE_ADS_ID: "G-123",
    });
    expect(t).toEqual({ matomo: null, adsId: null });
  });

  it("mit Kennungen: Dienste laden erst nach Einwilligung", () => {
    const t = trackingSettings({
      MATOMO_URL: "https://stats.example.de/",
      MATOMO_SITE_ID: "3",
      GOOGLE_ADS_ID: "aw-12345",
    });
    const config = trackingConsent(t)!;
    expect(config.integrations.gtagIds).toEqual(["AW-12345"]);
    expect(config.integrations.gtagMode).toBe("basic");
    expect(config.categories.map((c) => c.key)).toEqual(["necessary", "statistics", "marketing"]);
    expect(matomoSnippet(t.matomo!)).toContain('"https://stats.example.de/"');
    expect(trackingCsp(t).script).toContain("https://stats.example.de");
  });

  it("CSP zur Laufzeit: ohne Kennungen nur der eigene Origin, mit Matomo dessen Host", () => {
    const off = contentSecurityPolicy(trackingSettings({}));
    expect(off).toContain("script-src 'self' 'unsafe-inline';");
    // Fremd ist nur der Player von YouTube (ohne Cookies, erst nach Klick)
    expect(off.replace("frame-src https://www.youtube-nocookie.com", "")).not.toContain("https://");
    expect(off).toContain("frame-src https://www.youtube-nocookie.com;");
    const on = contentSecurityPolicy(
      trackingSettings({ MATOMO_URL: "https://analytics.klatxt.de/", MATOMO_SITE_ID: "10" }),
    );
    expect(on).toContain("script-src 'self' 'unsafe-inline' https://analytics.klatxt.de;");
    expect(on).toContain("connect-src 'self' https://analytics.klatxt.de;");
    expect(on).toContain("frame-ancestors 'self'");
  });

  it("nur Matomo (wie in der Cloud): eigener Banner statt der Vorgaben, Cookie-Domain im Tag", () => {
    const t = trackingSettings({
      MATOMO_URL: "https://analytics.klatxt.de/",
      MATOMO_SITE_ID: "10",
      MATOMO_COOKIE_DOMAIN: "*.wawisys.com",
    });
    const config = trackingConsent(t)!;
    expect(config.general.cookieName).toBe("wws_site_consent");
    expect(config.categories.map((c) => c.key)).toEqual(["necessary", "statistics"]);
    expect(matomoSnippet(t.matomo!)).toContain(`_paq.push(['setCookieDomain',"*.wawisys.com"]);`);
  });
});
