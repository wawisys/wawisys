import { describe, expect, it } from "vitest";
import { mergePrivacySection, parseConsentConfig, PRIVACY_HEADING, privacySection } from "../src";

const cfg = parseConsentConfig({
  integrations: { matomoUrl: "https://stats.mein-shop.de", matomoSiteId: "1", metaPixelId: "42" },
});

describe("Baustein für die Datenschutzerklärung (K2)", () => {
  it("nennt die aktiven Dienste je Kategorie mit allen Angaben", () => {
    const text = privacySection(cfg);
    expect(text.startsWith(`# ${PRIVACY_HEADING}`)).toBe(true);
    expect(text).toContain("## Unbedingt notwendige Cookies (immer aktiv)");
    expect(text).toContain("## Analyse-Cookies\n");
    expect(text).toContain("Matomo\n- Anbieter: Shopbetreiber (selbst betrieben)");
    expect(text).toContain("- Cookies: _pk_id*, _pk_ses*");
    expect(text).toContain("- Übermittlung in Drittländer: USA (EU-US Data Privacy Framework)");
    // Kategorien ohne Dienste fehlen
    expect(text).not.toContain("Funktions- oder Anpassungs-Cookies");
  });

  it("übernimmt den Abschnitt ans Ende und ersetzt ihn beim nächsten Mal", () => {
    const own = "# Datenschutzerklärung\n\nUnser Text.\n\n# Ihre Rechte\n\nAuskunft …";
    const first = mergePrivacySection(own, privacySection(cfg));
    expect(first.indexOf(PRIVACY_HEADING)).toBeGreaterThan(first.indexOf("Ihre Rechte"));
    // Nach dem Abschnitt kommt eigener Text – der bleibt beim Ersetzen erhalten
    const withMore = `${first}\n# Kontakt\n\nhallo@shop.de\n`;
    const second = mergePrivacySection(
      withMore,
      privacySection(parseConsentConfig({ integrations: { metaPixelId: "42" } })),
    );
    expect(second.match(new RegExp(PRIVACY_HEADING, "g"))).toHaveLength(1);
    expect(second).not.toContain("Matomo");
    expect(second).toContain("Meta Pixel");
    expect(second).toContain("# Ihre Rechte");
    expect(second.trimEnd().endsWith("hallo@shop.de")).toBe(true);
  });

  it("leere Datenschutzerklärung: nur der Abschnitt", () => {
    expect(mergePrivacySection("", "# X")).toBe("# X\n");
  });
});
