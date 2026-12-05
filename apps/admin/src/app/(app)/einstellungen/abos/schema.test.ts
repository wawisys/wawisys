import { describe, expect, it } from "vitest";
import { parsePlanForm, parseReasonsForm } from "./schema";

const form = (values: Record<string, string>) => (name: string) => values[name] ?? "";

const base = {
  name: "Alle 4 Wochen",
  intervalCount: "4",
  intervalUnit: "week",
  discountType: "percent",
  discountValue: "10",
  stepFrom0: "4",
  stepType0: "percent",
  stepValue0: "15",
  shipping: "normal",
};

describe("parsePlanForm", () => {
  it("liest Intervall, Rabatt und Staffel", () => {
    const result = parsePlanForm(form(base), true);
    expect(result).toEqual({
      ok: true,
      data: {
        name: "Alle 4 Wochen",
        intervalUnit: "week",
        intervalCount: 4,
        discount: { type: "percent", value: 10 },
        discountSteps: [{ from: 4, discount: { type: "percent", value: 15 } }],
        minDeliveries: null,
        maxDeliveries: null,
        setupFee: 0,
        minOrderValue: null,
        shipping: "normal",
        multiDiscount: null,
        gift: null,
        trial: null,
        fixed: null,
        prepaid: null,
        membership: null,
        active: true,
      },
    });
  });

  it("Beträge in Cent, leere Staffelzeilen fallen weg", () => {
    const result = parsePlanForm(
      form({
        ...base,
        discountType: "fixed",
        discountValue: "9,90",
        stepFrom0: "",
        setupFee: "5",
        minOrderValue: "20,00",
        minDeliveries: "3",
      }),
      false,
    );
    expect(result.ok && result.data).toMatchObject({
      discount: { type: "fixed", value: 990 },
      discountSteps: [],
      setupFee: 500,
      minOrderValue: 2000,
      minDeliveries: 3,
      active: false,
    });
  });

  it("deutsche Fehler je Feld, auch die Laufzeitgrenze", () => {
    const result = parsePlanForm(
      form({
        ...base,
        name: "",
        discountValue: "120",
        intervalUnit: "month",
        intervalCount: "1",
      }),
      true,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldErrors.name).toBe("Bitte einen Namen angeben.");
    expect(result.fieldErrors.discount).toBe("Prozent als ganze Zahl von 1 bis 100.");

    const long = parsePlanForm(
      form({ ...base, intervalUnit: "month", intervalCount: "1", minDeliveries: "25" }),
      true,
    );
    expect(!long.ok && long.fieldErrors.minDeliveries).toContain("24 Monate");
    const big = parsePlanForm(form({ ...base, intervalUnit: "year", intervalCount: "3" }), true);
    expect(!big.ok && big.fieldErrors.intervalCount).toBe("Intervall zwischen 1 und 2 wählen.");
  });
});

describe("parseReasonsForm", () => {
  it("liest Gründe mit Angebot, überspringt leere Zeilen, vergibt neue Kennungen", () => {
    const result = parseReasonsForm(
      form({
        reasonId0: "too_expensive",
        reasonLabel0: "Zu teuer",
        offerType0: "discount",
        offerPercent0: "20",
        offerDeliveries0: "2",
        reasonLabel1: "",
        reasonLabel2: "Ich ziehe um",
        offerType2: "pause",
        offerDays2: "30",
        reasonId3: "other",
        reasonLabel3: "Nichts davon",
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.reasons[0]).toEqual({
      id: "too_expensive",
      label: "Zu teuer",
      offer: { type: "discount", percent: 20, deliveries: 2 },
    });
    expect(result.reasons[1]!.offer).toEqual({ type: "pause", days: 30 });
    expect(result.reasons[1]!.id).toMatch(/^r/);
    // „other“ ist fest vergeben – die Zeile bekommt eine eigene Kennung
    expect(result.reasons[2]!.id).not.toBe("other");
    expect(result.reasons[2]!.offer).toBeNull();
  });

  it("meldet Angebote außerhalb der Grenzen", () => {
    const result = parseReasonsForm(
      form({
        reasonLabel0: "Zu teuer",
        offerType0: "discount",
        offerPercent0: "90",
        offerDeliveries0: "3",
      }),
    );
    expect(result).toEqual({
      ok: false,
      error: "„Zu teuer“: Rabatt als ganze Zahl von 1 bis 50 %.",
    });
  });
});

describe("parsePlanForm – Kundenbindung", () => {
  const gift = "3f6c8a52-1b0e-4c8e-9a43-2a9d1c0b7e11";
  it("liest Mehrartikel-Rabatt und Geschenk", () => {
    const result = parsePlanForm(
      form({
        ...base,
        multiMinLines: "2",
        multiType: "percent",
        multiValue: "15",
        giftVariantId: gift,
        giftQuantity: "1",
        giftDelivery: "3",
      }),
      true,
    );
    expect(result.ok && result.data.multiDiscount).toEqual({
      minLines: 2,
      discount: { type: "percent", value: 15 },
    });
    expect(result.ok && result.data.gift).toEqual({
      variantId: gift,
      quantity: 1,
      delivery: 3,
      title: "",
    });
  });

  it("leer = nichts; ab 1 Artikel und Lieferung 0 sind Fehler", () => {
    const empty = parsePlanForm(form(base), true);
    expect(empty.ok && [empty.data.multiDiscount, empty.data.gift]).toEqual([null, null]);
    const bad = parsePlanForm(
      form({
        ...base,
        multiMinLines: "1",
        multiType: "percent",
        multiValue: "15",
        giftVariantId: gift,
        giftDelivery: "0",
      }),
      true,
    );
    expect(bad.ok).toBe(false);
    expect(!bad.ok && Object.keys(bad.fieldErrors).sort()).toEqual(["gift", "multiDiscount"]);
  });
});

describe("parsePlanForm – Probezeit und feste Termine", () => {
  it("Probezeit ohne Prozent = gratis; feste Termine setzen monatlich", () => {
    const trial = parsePlanForm(form({ ...base, trialDays: "14" }), true);
    expect(trial.ok && trial.data.trial).toEqual({ days: 14, percent: 100 });
    const fixed = parsePlanForm(form({ ...base, fixedDays: "1, 15", fixedCutoff: "5" }), true);
    expect(fixed.ok && fixed.data).toMatchObject({
      fixed: { days: [1, 15], cutoffDays: 5 },
      intervalUnit: "month",
      intervalCount: 1,
    });
    const both = parsePlanForm(form({ ...base, trialDays: "14", fixedDays: "1" }), true);
    expect(!both.ok && both.fieldErrors.fixed).toBeTruthy();
  });
});

describe("Prepaid (S7)", () => {
  it("liest Lieferungen und was danach passiert", () => {
    const result = parsePlanForm(
      form({ ...base, prepaidDeliveries: "6", prepaidAfter: "continue" }),
      true,
    );
    expect(result.ok && result.data.prepaid).toEqual({ deliveries: 6, after: "continue" });
    const bad = parsePlanForm(form({ ...base, prepaidDeliveries: "1" }), true);
    expect(!bad.ok && bad.fieldErrors.prepaid).toBe("Prepaid mit 2 bis 24 Lieferungen.");
  });
});

describe("Mitgliedschaft (S8)", () => {
  it("Rabatt in Prozent, leer = keine", () => {
    const result = parsePlanForm(form({ ...base, memberPercent: "15" }), true);
    expect(result.ok && result.data.membership).toEqual({ percent: 15 });
    const none = parsePlanForm(form(base), true);
    expect(none.ok && none.data.membership).toBeNull();
  });
  it("höchstens 50 %", () => {
    const result = parsePlanForm(form({ ...base, memberPercent: "60" }), true);
    expect(result.ok ? null : result.fieldErrors.membership).toBe("Mitgliederrabatt 1 bis 50 %.");
  });
});
