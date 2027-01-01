import { describe, expect, it } from "vitest";
import {
  bannerKey,
  bannerLines,
  evaluateShopCheck,
  kindTextsProblem,
  offerHref,
  STANDARD_PROMOTION_TEXTS,
  textsProblem,
  offerMailBundle,
  offerMailContent,
  STANDARD_SALE_TEXTS,
  standardTexts,
} from "./automation-rules.js";
import { formatPrice } from "./catalog-rules.js";
import {
  promotionReason,
  salePrice,
  saleReason,
  saleReference,
  saleUntil,
  skippedText,
} from "./sale-rules.js";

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

describe("Rabattaktion (Sprint M20)", () => {
  const content = {
    productTitle: "Kekse",
    bannerTitle: STANDARD_PROMOTION_TEXTS.bannerTitle,
    percent: 20,
    offerPrice: 800,
    listPrice: 1000,
    bestBefore: null,
    saleEndsOn: "2027-01-15",
    promotion: { slug: "kekse", articles: 12 },
  };
  const colors = { brand: "a", surface: "b" };

  it("Banner: Zahl der Artikel statt eines Preises, Link auf die Aktionsseite", () => {
    expect(bannerLines(content)).toMatchObject({
      title: "20 % auf Kekse",
      badge: "−20 %",
      price: "12 Artikel",
      listPrice: "",
      note: `${promotionReason(20)} – Angebot bis 15.01.2027`,
    });
    expect(offerHref(content, "hafer")).toBe("/aktion/kekse");
    // Andere Zahl der Artikel: Bilder neu erzeugen
    const more = { ...content, promotion: { slug: "kekse", articles: 11 } };
    expect(bannerKey(more, "side", null, colors)).not.toBe(
      bannerKey(content, "side", null, colors),
    );
  });

  it("Mail: ein Knopf zur Aktion, kein einzelner Preis – auch neben einem anderen Angebot", () => {
    expect(textsProblem(STANDARD_PROMOTION_TEXTS)).toBeNull();
    const mail = offerMailContent(
      {
        content,
        texts: STANDARD_PROMOTION_TEXTS,
        endsOn: "2027-01-15",
        unitPrice: "8,00 € / 1 kg",
        productSlug: "hafer",
      },
      null,
    );
    expect(mail).toMatchObject({ ctaLabel: "Zur Aktion", ctaHref: "/aktion/kekse" });
    expect(mail.body).toContain("**20 % Rabatt** auf 12 Artikel");
    expect(mail.body).not.toMatch(/€/);
    const bundle = offerMailBundle({ ...mail, ctaLabel: "Zum Angebot" }, [
      { content: mail, remnant: false },
    ]);
    expect(bundle.body).toContain("[Zur Aktion](/aktion/kekse)");
  });

  it("nennt, warum Artikel fehlen", () => {
    expect(skippedText({})).toBe("");
    expect(skippedText({ stock: 3, offered: 1 })).toBe("1 schon im Angebot, 3 ohne Bestand");
  });

  it("Prüfung: auch die Aktionsseite muss laden, das Banner dorthin führen", () => {
    const expected = { ...content, productSlug: "hafer" };
    const product = { status: 200, html: "" };
    const home = {
      status: 200,
      html: '<section data-angebotsbanner=""><a href="/aktion/kekse">20 %</a></section>',
    };
    const result = (promotion: { status: number; html: string } | null) =>
      Object.fromEntries(
        evaluateShopCheck({ product, home, promotion }, expected).map((i) => [i.key, i]),
      );
    expect(result({ status: 200, html: "" })).toMatchObject({
      page: { ok: true },
      banner: { ok: true },
    });
    expect(result({ status: 500, html: "" }).page).toMatchObject({
      ok: false,
      message: "Aktionsseite antwortet mit 500.",
    });
    expect(result(null).page!.ok).toBe(false);
  });
});
