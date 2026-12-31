import { describe, expect, it } from "vitest";
import {
  bannerLines,
  kindTextsProblem,
  offerMailContent,
  STANDARD_SALE_TEXTS,
  standardTexts,
} from "./automation-rules.js";
import { formatPrice } from "./catalog-rules.js";
import { salePrice, saleReason, saleReference, saleUntil } from "./sale-rules.js";

describe("Befristeter Rabatt (Sprint M19)", () => {
  it("rechnet vom Tiefstpreis der letzten 30 Tage, höchstens vom aktuellen Preis", () => {
    expect(saleReference(2000, 1800)).toBe(1800);
    expect(saleReference(2000, 2200)).toBe(2000);
    expect(saleReference(2000, undefined)).toBe(2000);
    expect(salePrice(2000, 1800, 20)).toBe(1440);
    // Auf volle Cent abgerundet
    expect(salePrice(999, undefined, 15)).toBe(849);
  });

  it("Pflichttexte nennen Ende und Tiefstpreis", () => {
    expect(saleUntil("2027-01-15")).toBe("Angebot bis 15.01.2027");
    expect(saleReason(20, 1800)).toBe(
      `Angebot: 20 % günstiger als der niedrigste Preis der letzten 30 Tage (${formatPrice(1800)})`,
    );
  });

  it("Banner und Mail: Tiefstpreis und Ende statt MHD oder Restposten", () => {
    const content = {
      productTitle: "Gartenschere",
      bannerTitle: "{artikel} jetzt günstiger",
      percent: 20,
      offerPrice: 1440,
      listPrice: 1800,
      bestBefore: null,
      saleEndsOn: "2027-01-15",
    };
    const lines = bannerLines(content);
    expect(lines.note).toBe(
      `Angebot: 20 % günstiger als der niedrigste Preis der letzten 30 Tage (${formatPrice(1800)}) – Angebot bis 15.01.2027`,
    );
    expect(lines.note).not.toMatch(/Restposten|Vorrat/);
    const mail = offerMailContent(
      {
        content,
        texts: STANDARD_SALE_TEXTS,
        endsOn: "2027-01-15",
        unitPrice: null,
        productSlug: "gartenschere",
      },
      null,
    );
    expect(mail.body).toContain("Angebot bis 15.01.2027, danach gilt wieder der normale Preis.");
    expect(mail.ctaHref).toBe("/produkt/gartenschere");
    expect(mail.subject).toBe("Nur für kurze Zeit günstiger: Gartenschere");
  });

  it("eigene Standardtexte, kein MHD im Text", () => {
    expect(standardTexts("sale")).toBe(STANDARD_SALE_TEXTS);
    expect(kindTextsProblem("sale", STANDARD_SALE_TEXTS)).toBeNull();
    expect(
      kindTextsProblem("sale", { ...STANDARD_SALE_TEXTS, mailText: "Haltbar bis {mhd}." }),
    ).toMatch("Befristeter Rabatt hat kein MHD");
  });
});
