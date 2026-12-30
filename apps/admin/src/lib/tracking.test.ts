import { describe, expect, it } from "vitest";
import { activeServices, buildConsentTags } from "@wawisys/consent";
import { trackingConsent, trackingCsp, trackingSettings } from "./tracking";
import { CSP, trackingPageCsp } from "./tracking-env";

describe("Tracking auf Login und Registrieren (K4)", () => {
  it("ohne Kennungen: aus, keine fremden Hosts", () => {
    const t = trackingSettings({});
    expect(trackingConsent(t)).toBeNull();
    expect(trackingCsp(t)).toEqual({ script: [], connect: [], img: [] });
  });

  it("mit Matomo und Google Ads: Banner, Dienste je Kategorie, Conversion-Label geprüft", () => {
    const t = trackingSettings({
      MATOMO_URL: "https://stats.wawisys.com",
      MATOMO_SITE_ID: "2",
      GOOGLE_ADS_ID: "aw-123456",
      GOOGLE_ADS_SIGNUP_LABEL: "AbC-123_x",
    });
    expect(t.signupLabel).toBe("AbC-123_x");
    const consent = trackingConsent(t)!;
    expect(consent.general.cookieName).toBe("wws_app_consent");
    expect(activeServices(consent).map((s) => [s.id, s.category])).toEqual([
      ["google", "marketing"],
      ["matomo", "statistics"],
    ]);
    expect(buildConsentTags(consent).every((tag) => tag.category !== null)).toBe(true);
    expect(trackingCsp(t).script).toEqual([
      "https://stats.wawisys.com",
      "https://www.googletagmanager.com",
      "https://www.google.com",
      "https://*.g.doubleclick.net",
    ]);
  });

  it("ungültiges Label wird ignoriert", () => {
    expect(
      trackingSettings({ GOOGLE_ADS_ID: "AW-1", GOOGLE_ADS_SIGNUP_LABEL: "x'; alert(1)" })
        .signupLabel,
    ).toBeNull();
  });

  it("CSP zur Laufzeit: ohne Kennungen die Basis, mit Matomo dessen Host; Cookie-Domain im Tag", () => {
    expect(trackingPageCsp(trackingSettings({}))).toBe(CSP);
    const env = {
      MATOMO_URL: "https://analytics.klatxt.de/",
      MATOMO_SITE_ID: "10",
      MATOMO_COOKIE_DOMAIN: "*.wawisys.com",
    };
    const t = trackingSettings(env);
    const csp = trackingPageCsp(t);
    expect(csp).toContain(
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://analytics.klatxt.de;",
    );
    expect(csp).toContain("frame-ancestors 'none'");
    // Nur Matomo (wie in der Cloud): eigener Banner, nicht die Vorgaben
    const consent = trackingConsent(t)!;
    expect(consent.general.cookieName).toBe("wws_app_consent");
    const matomo = activeServices(consent).find((s) => s.id === "matomo")!;
    expect(matomo.tags[0]?.inline).toContain(`_paq.push(['setCookieDomain',"*.wawisys.com"]);`);
    expect(
      trackingSettings({ ...env, MATOMO_COOKIE_DOMAIN: "evil.com/x" }).matomo?.cookieDomain,
    ).toBeNull();
  });
});
