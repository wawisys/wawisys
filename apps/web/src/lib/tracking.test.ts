import { describe, expect, it } from "vitest";
import { matomoSnippet, trackingConsent, trackingCsp, trackingSettings } from "./tracking";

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
});
