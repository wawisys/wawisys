import { describe, expect, it } from "vitest";
import {
  bannerLines,
  configProblem,
  mhdWeeklyConfig,
  offerMailBundle,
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
  slowMoverLimitsProblem,
  slowMoverReason,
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

describe("Restposten automatisch erkennen (Sprint M15)", () => {
  const limits = { days: 90, months: 6 };
  const base = {
    onHand: 20,
    sold: 0,
    windowDays: 90,
    daysSinceSale: null,
    ageDays: 200,
    subscriptionNeed: 0,
  };

  it("noch nie verkauft oder lange kein Verkauf", () => {
    expect(slowMoverReason(base, limits)).toBe("seit 200 Tagen im Lager, noch nie verkauft");
    expect(slowMoverReason({ ...base, daysSinceSale: 143, sold: 0 }, limits)).toBe(
      "seit 143 Tagen kein Verkauf",
    );
  });

  it("Bestand reicht zu lange", () => {
    // 3 Stück in 90 Tagen → 1 je Monat, 20 Stück reichen 20 Monate
    expect(slowMoverReason({ ...base, sold: 3, daysSinceSale: 10 }, limits)).toBe(
      "Bestand reicht 20 Monate",
    );
    // 30 in 90 Tagen → 10 je Monat, 20 Stück = 2 Monate: kein Ladenhüter
    expect(slowMoverReason({ ...base, sold: 30, daysSinceSale: 2 }, limits)).toBeNull();
    expect(slowMoverReason({ ...base, sold: 1, daysSinceSale: 5, onHand: 5000 }, limits)).toBe(
      "Bestand reicht über 100 Monate",
    );
  });

  it("neue Artikel, leerer Bestand und Abos zählen nicht als Ladenhüter", () => {
    expect(slowMoverReason({ ...base, ageDays: 60 }, limits)).toBeNull();
    expect(slowMoverReason({ ...base, ageDays: null }, limits)).toBeNull();
    expect(slowMoverReason({ ...base, onHand: 0 }, limits)).toBeNull();
    // Abo-Bedarf deckt den Bestand: kein Ladenhüter, auch ohne Einzelverkauf
    expect(slowMoverReason({ ...base, subscriptionNeed: 20 }, limits)).toBeNull();
    // Abo-Bedarf 6 Stück in 6 Monaten → 1 je Monat, 20 Stück reichen 20 Monate
    expect(slowMoverReason({ ...base, subscriptionNeed: 6 }, limits)).toBe(
      "Bestand reicht 20 Monate",
    );
  });

  it("Grenzen sind einstellbar und werden geprüft", () => {
    expect(slowMoverReason({ ...base, daysSinceSale: 40 }, { days: 30, months: 6 })).toBe(
      "seit 40 Tagen kein Verkauf",
    );
    expect(slowMoverLimitsProblem({ days: 90, months: 6 })).toBeNull();
    expect(slowMoverLimitsProblem({ days: 10, months: 6 })).toMatch(/30 bis 365/);
    expect(slowMoverLimitsProblem({ days: 90, months: 30 })).toMatch(/1 bis 24/);
    expect(configProblem(mhdWeeklyConfig({ remnantPercent: 95 }))).toMatch(/Restposten: 1 bis 90/);
    expect(configProblem(mhdWeeklyConfig({}))).toBeNull();
  });
});

describe("Eine Angebotsmail für MHD-Angebot und Restposten (Sprint M15)", () => {
  it("hängt den Restposten mit eigenem Link unter das erste Angebot", () => {
    const main = {
      subject: "Butterkekse günstiger",
      preheader: "Nur diese Woche",
      body: "## Butterkekse",
      ctaLabel: "Zum Angebot",
      ctaHref: "/produkt/kekse?angebot=1",
    };
    const extra = { ...main, subject: "Restposten", body: "## Messer", ctaHref: "/produkt/messer" };
    expect(offerMailBundle(main, [])).toEqual(main);
    expect(offerMailBundle(main, [{ content: extra, remnant: true }])).toEqual({
      ...main,
      body: "## Butterkekse\n\n---\n\n## Messer\n\n[Zum Restposten](/produkt/messer)",
    });
  });
});
