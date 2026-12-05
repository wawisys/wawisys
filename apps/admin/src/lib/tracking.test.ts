import { describe, expect, it } from "vitest";
import { activeServices, buildConsentTags } from "@wawisys/consent";
import { trackingConsent, trackingCsp, trackingSettings } from "./tracking";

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
});
