import {
  ConsentConfigSchema,
  defaultConsentConfig,
  parseConsentConfig,
  toPublicConfig,
} from "../src/schema";

describe("ConsentConfigSchema", () => {
  it("liefert vollständige Standardwerte aus leerem Objekt", () => {
    const cfg = defaultConsentConfig();
    expect(cfg.general.version).toBe(1);
    expect(cfg.design.colors.accent).toBe("#000000");
    expect(cfg.categories.map((c) => c.key)).toEqual([
      "necessary",
      "statistics",
      "preferences",
      "marketing",
    ]);
    expect(cfg.categories[0]?.required).toBe(true);
  });

  it("ergänzt fehlende Felder in alten Datensätzen", () => {
    const cfg = parseConsentConfig({ design: { colors: { bg: "#fafafa" } } });
    expect(cfg.design.colors.bg).toBe("#fafafa");
    expect(cfg.design.colors.text).toBe("#000000");
    expect(cfg.texts.btnAcceptAll).toBe("Alle zulassen");
  });

  it("lehnt ungültige Farben und Schriften ab", () => {
    expect(ConsentConfigSchema.safeParse({ design: { colors: { bg: "red" } } }).success).toBe(
      false,
    );
    expect(
      ConsentConfigSchema.safeParse({ design: { fontFamily: "x;}body{display:none" } }).success,
    ).toBe(false);
  });

  it("lehnt javascript:-URLs ab", () => {
    expect(
      ConsentConfigSchema.safeParse({ texts: { policyUrl: "javascript:alert(1)" } }).success,
    ).toBe(false);
  });

  it("erkennt doppelte Kategorie-IDs und unbekannte Integrations-Kategorien", () => {
    const dup = ConsentConfigSchema.safeParse({
      categories: [
        { key: "a", title: "A", required: true },
        { key: "a", title: "B" },
      ],
      integrations: { gtagCategory: "a", metaCategory: "a" },
    });
    expect(dup.success).toBe(false);
    const unknown = ConsentConfigSchema.safeParse({ integrations: { metaCategory: "gibtsnicht" } });
    expect(unknown.success).toBe(false);
  });

  it("fällt bei kaputten Daten auf Standard zurück", () => {
    expect(parseConsentConfig({ categories: "kaputt" }).categories).toHaveLength(4);
    expect(parseConsentConfig(null).general.cookieName).toBe("wws_consent");
  });

  it("gibt öffentlich keine Integrations-IDs heraus", () => {
    const pub = toPublicConfig(parseConsentConfig({ integrations: { metaPixelId: "123" } }));
    expect(JSON.stringify(pub)).not.toContain("metaPixelId");
  });

  it("lässt keine fremden Hosts als „relativen“ Link durch", () => {
    const bad = ["//boese.example/x", "/\\boese.example", "javascript:alert(1)"];
    for (const privacyUrl of bad) {
      const r = ConsentConfigSchema.safeParse({
        categories: [
          { key: "necessary", title: "N", required: true, services: [{ name: "X", privacyUrl }] },
        ],
        integrations: { gtagCategory: "necessary", metaCategory: "necessary" },
      });
      expect(r.success).toBe(false);
    }
  });

  it("Google-Tag lädt standardmäßig erst nach Einwilligung", () => {
    expect(defaultConsentConfig().integrations.gtagMode).toBe("basic");
  });
});
