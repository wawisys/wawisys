import { describe, expect, it } from "vitest";
import {
  berlinParts,
  configProblem,
  DEFAULT_MHD_WEEKLY,
  dayInWeek,
  fillTexts,
  isoWeek,
  rankCandidates,
  reached,
  STANDARD_TEXTS,
  textProblem,
  textsProblem,
  type BatchCandidate,
} from "./automation-rules.js";

const candidate = (over: Partial<BatchCandidate>): BatchCandidate => ({
  batchId: "b",
  variantId: "v",
  productTitle: "Kekse",
  label: "",
  batchNumber: "K-1",
  bestBefore: "2027-02-12",
  onHand: 120,
  listPrice: 499,
  dailySales: 1.5,
  hasImage: true,
  ...over,
});

describe("Zeitplan", () => {
  it("rechnet in Europe/Berlin, auch über die Zeitumstellung", () => {
    // 07:30 UTC im Winter = 08:30 Berlin, Mittwoch
    expect(berlinParts(new Date("2027-01-06T07:30:00Z"))).toEqual({
      date: "2027-01-06",
      weekday: 3,
      hour: 8,
    });
    // Sommer: 06:30 UTC = 08:30 Berlin
    expect(berlinParts(new Date("2027-07-07T06:30:00Z")).hour).toBe(8);
    expect(reached(new Date("2027-01-06T06:59:00Z"), 3, 8)).toBe(false);
    expect(reached(new Date("2027-01-06T07:00:00Z"), 3, 8)).toBe(true);
    expect(reached(new Date("2027-01-06T07:00:00Z"), 4, 8)).toBe(false);
  });

  it("Kalenderwoche nach ISO, auch am Jahreswechsel", () => {
    expect(isoWeek("2027-01-06")).toBe("2027-W01");
    expect(isoWeek("2026-12-31")).toBe("2026-W53");
    expect(isoWeek("2027-01-04")).toBe("2027-W01");
    expect(dayInWeek("2027-01-06", 4)).toBe("2027-01-07");
  });

  it("prüft die Einstellungen", () => {
    expect(configProblem(DEFAULT_MHD_WEEKLY)).toBeNull();
    expect(configProblem({ ...DEFAULT_MHD_WEEKLY, liveDay: 2 })).toMatch(/nach dem Vorbereiten/);
    expect(configProblem({ ...DEFAULT_MHD_WEEKLY, minDays: 10 })).toMatch(/Ende vor dem MHD/);
    expect(configProblem({ ...DEFAULT_MHD_WEEKLY, maxDays: 20 })).toMatch(/Höchste/);
  });
});

describe("Auswahl der Charge", () => {
  it("Beispiel aus dem Konzept: 120 Stück, 1,5 je Tag, Rang nach Rest × Preis", () => {
    const [best] = rankCandidates([candidate({})], DEFAULT_MHD_WEEKLY, "2027-01-07");
    // Letzter Verkaufstag 17 Tage vor dem MHD = 26.01., 19 Tage → 28,5 verkauft, 92 bleiben
    expect(best).toMatchObject({
      lastSaleDay: "2027-01-26",
      expectedRest: 92,
      percent: 20,
      offerPrice: 399,
      excluded: null,
    });
    expect(best!.rank).toBe(92 * 499);
  });

  it("schließt aus: ohne Bild, zu wenig, zu spät, zu früh, verkauft sich ohnehin", () => {
    const today = "2027-01-07";
    const verdicts = rankCandidates(
      [
        candidate({ batchId: "bild", hasImage: false }),
        candidate({ batchId: "wenig", onHand: 5 }),
        candidate({ batchId: "spaet", bestBefore: "2027-01-25" }),
        candidate({ batchId: "frueh", bestBefore: "2027-06-01" }),
        candidate({ batchId: "laeuft", dailySales: 20 }),
        candidate({ batchId: "klein", onHand: 30, dailySales: 0 }),
        candidate({ batchId: "gross", onHand: 200, dailySales: 0 }),
      ],
      DEFAULT_MHD_WEEKLY,
      today,
    );
    expect(verdicts.filter((v) => !v.excluded).map((v) => v.batchId)).toEqual(["gross", "klein"]);
    const reason = (id: string) => verdicts.find((v) => v.batchId === id)!.excluded;
    expect(reason("bild")).toBe("Artikel ohne Bild");
    expect(reason("wenig")).toBe("Weniger als 10 Stück");
    expect(reason("spaet")).toBe("Zu spät für das Wochenangebot");
    expect(reason("frueh")).toBe("MHD noch weit weg");
    expect(reason("laeuft")).toBe("Verkauft sich voraussichtlich ohne Angebot");
  });
});

describe("Textprüfung", () => {
  it("Standardtext besteht die eigene Prüfung", () => {
    expect(textsProblem(STANDARD_TEXTS)).toBeNull();
  });

  it("verwirft eigene Zahlen, Preise, Links, unbekannte Platzhalter und Gesundheitsversprechen", () => {
    expect(textProblem("subject", "Jetzt {prozent} % sparen")).toBeNull();
    expect(textProblem("subject", "Jetzt viel % sparen")).toMatch(/Prozente/);
    expect(textProblem("subject", "Nur 3,99 Euro")).toMatch(/Zahlen/);
    expect(textProblem("subject", "Bis zum zwölften – 90 % Rabatt")).toMatch(/Zahlen/);
    expect(textProblem("subject", "Ab {datum} günstiger")).toMatch(/Platzhalter/);
    expect(textProblem("mailText", "Mehr unter www.beispiel.de")).toMatch(/Link/);
    expect(textProblem("mailText", "Stärkt dein Immunsystem")).toMatch(/Gesundheitsversprechen/);
    expect(textProblem("subject", "")).toMatch(/fehlt/);
    expect(textProblem("bannerTitle", "x".repeat(61))).toMatch(/länger als 60/);
    expect(textProblem("subject", "{artikel} für {preis} statt {normalpreis}")).toBeNull();
  });

  it("füllt Platzhalter", () => {
    const filled = fillTexts(STANDARD_TEXTS, {
      artikel: "Butterkekse",
      prozent: "20",
      preis: "2,79 €",
      normalpreis: "3,49 €",
      mhd: "05.02.2027",
    });
    expect(filled.subject).toBe("Diese Woche günstiger: Butterkekse");
    expect(filled.mailText).toContain("für 2,79 € statt 3,49 €");
    expect(filled.mailText).toContain("05.02.2027");
  });
});
