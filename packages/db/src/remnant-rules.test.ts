import { describe, expect, it } from "vitest";
import {
  bannerLines,
  evaluateShopCheck,
  kindTextsProblem,
  offerHref,
  offerMailContent,
  STANDARD_REMNANT_TEXTS,
  STANDARD_TEXTS,
} from "./automation-rules.js";
import {
  remnantPercentOf,
  remnantPrice,
  remnantReason,
  remnantReference,
} from "./remnant-rules.js";

const content = {
  productTitle: "Mähroboter-Messer",
  bannerTitle: "{artikel} jetzt günstiger",
  percent: 30,
  offerPrice: 630,
  listPrice: 900,
  bestBefore: null,
};

describe("Restbestand: Preis und Pflichttext", () => {
  it("rechnet vom Tiefstpreis der letzten 30 Tage, höchstens vom aktuellen Preis", () => {
    expect(remnantReference(1000, 900)).toBe(900);
    expect(remnantReference(1000, 1200)).toBe(1000);
    expect(remnantReference(1000, undefined)).toBe(1000);
    expect(remnantPrice(1000, 900, 30)).toBe(630);
    expect(remnantPrice(999, undefined, 30)).toBe(699);
    expect(remnantPercentOf(900, 630)).toBe(30);
    expect(remnantPercentOf(900, 900)).toBe(0);
  });

  it("nennt den Tiefstpreis in Banner und Mail, kein MHD, Link ohne Angebotsoption", () => {
    expect(remnantReason(30, 900)).toMatch(
      /^Restposten: 30 % günstiger als der niedrigste Preis der letzten 30 Tage \(9,00\s€\)$/,
    );
    const lines = bannerLines(content);
    expect(lines.note).toContain("niedrigste Preis der letzten 30 Tage");
    expect(lines.note).not.toMatch(/MHD/);
    expect(offerHref(content, "messer")).toBe("/produkt/messer");
    expect(offerHref({ bestBefore: "2027-01-31" }, "kekse")).toBe("/produkt/kekse?angebot=1");
    const mail = offerMailContent(
      {
        content,
        texts: STANDARD_REMNANT_TEXTS,
        endsOn: "2027-01-06",
        unitPrice: null,
        productSlug: "messer",
      },
      null,
    );
    expect(mail.body).toContain("Restposten");
    expect(mail.body).not.toMatch(/haltbar|MHD/);
    expect(mail.ctaHref).toBe("/produkt/messer");
  });

  it("Texte für Restbestand ohne MHD und Haltbarkeit", () => {
    expect(kindTextsProblem("remnant", STANDARD_REMNANT_TEXTS)).toBeNull();
    expect(kindTextsProblem("remnant", STANDARD_TEXTS)).toMatch(/kein MHD/);
    expect(kindTextsProblem("mhd", STANDARD_TEXTS)).toBeNull();
  });

  it("Shopprüfung: Preis, Prozent und Tiefstpreis-Hinweis statt MHD", () => {
    const html = (body: string) => ({ status: 200, html: `<main>${body}</main>` });
    const product = html(
      `<p>6,30 €</p><p>Restposten: 30 % günstiger als der niedrigste Preis der letzten 30 Tage (9,00 €)</p><button data-wws="kaufen-knopf">In den Warenkorb</button>`,
    );
    const home = html(`<section data-angebotsbanner=""><a href="/produkt/messer">x</a></section>`);
    const items = evaluateShopCheck(
      { product, home },
      { productSlug: "messer", offerPrice: 630, percent: 30, bestBefore: null },
    );
    expect(items.every((i) => i.ok)).toBe(true);
    const missing = evaluateShopCheck(
      { product: html(`<p>6,30 €</p><p>30 % günstiger</p>`), home },
      { productSlug: "messer", offerPrice: 630, percent: 30, bestBefore: null },
    );
    expect(missing.find((i) => i.key === "note")).toMatchObject({ ok: false });
  });
});
