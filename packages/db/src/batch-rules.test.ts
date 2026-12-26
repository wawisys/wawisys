import { describe, expect, it } from "vitest";
import {
  addDays,
  batchStatus,
  berlinToday,
  formatBestBefore,
  normalizeBatchNumber,
  parseBestBefore,
  RECALL_SUBJECT_MAX,
  recallDraft,
  recallProblem,
} from "./batch-rules.js";

/* Chargen und MHD (Phase M2): Datum lesen, Ampel, „heute“ in Deutschland. */
describe("MHD", () => {
  it("liest deutsche Schreibweisen, Monat/Jahr = Monatsende", () => {
    expect(parseBestBefore("31.12.2027")).toBe("2027-12-31");
    expect(parseBestBefore("1.3.27")).toBe("2027-03-01");
    expect(parseBestBefore("2/2028")).toBe("2028-02-29");
    expect(parseBestBefore("02.2027")).toBe("2027-02-28");
    expect(parseBestBefore("2027-06-15")).toBe("2027-06-15");
    expect(parseBestBefore("  ")).toBeNull();
    expect(parseBestBefore("31.02.2027")).toBe("invalid");
    expect(parseBestBefore("morgen")).toBe("invalid");
    expect(parseBestBefore("01.01.1999")).toBe("invalid");
  });

  it("Ampel: abgelaufen ab dem Tag nach dem MHD, gelb 30 Tage vorher", () => {
    expect(batchStatus("2026-12-23", "2026-12-24")).toBe("expired");
    expect(batchStatus("2026-12-24", "2026-12-24")).toBe("soon");
    expect(batchStatus("2027-01-23", "2026-12-24")).toBe("soon");
    expect(batchStatus("2027-01-24", "2026-12-24")).toBe("ok");
    expect(batchStatus(null, "2026-12-24")).toBe("ok");
  });

  it("heute gilt in Deutschland, Tage über den Monatswechsel", () => {
    // 23:30 UTC am 31.12. ist in Berlin schon Neujahr
    expect(berlinToday(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
    expect(addDays("2027-02-27", 2)).toBe("2027-03-01");
    expect(addDays("2027-03-28", 1)).toBe("2027-03-29");
    expect(formatBestBefore("2027-03-01")).toBe("01.03.2027");
    expect(formatBestBefore(null)).toBe("ohne MHD");
  });

  it("Chargennummer: Leerzeichen zusammengezogen, höchstens 40 Zeichen", () => {
    expect(normalizeBatchNumber("  L 24   12 ")).toBe("L 24 12");
    expect(normalizeBatchNumber("x".repeat(41))).toBeNull();
  });
});

/* Rückruf (Sprint M3): vorbefüllter Text und Prüfung */
describe("Rückruf", () => {
  it("Vorlage nennt Shop, Artikel, Charge und MHD", () => {
    const d = recallDraft({
      shopName: "Röstwerk",
      productTitle: "Kaffee",
      variantLabel: "500 g",
      batchNumber: "L1",
      bestBefore: "2027-03-12",
    });
    expect(d.subject).toBe("Wichtig: Rückruf von „Kaffee“, Charge L1");
    expect(d.body).toContain("bei Röstwerk „Kaffee (500 g)“ gekauft");
    expect(d.body).toContain("Charge L1, MHD 12.03.2027");
    expect(recallProblem(d)).toBeNull();
    const ohne = recallDraft({
      ...{ shopName: "R", productTitle: "Tee", variantLabel: "" },
      batchNumber: "X",
      bestBefore: null,
    });
    expect(ohne.body).toContain("„Tee“ gekauft. Bei der Charge X haben");
  });

  it("Betreff und Text sind Pflicht und begrenzt", () => {
    expect(recallProblem({ subject: " ", body: "x" })).toBe("Bitte gib einen Betreff an.");
    expect(recallProblem({ subject: "x", body: "" })).toBe("Bitte gib einen Text an.");
    expect(recallProblem({ subject: "x".repeat(RECALL_SUBJECT_MAX + 1), body: "x" })).toMatch(
      /höchstens/,
    );
  });
});
