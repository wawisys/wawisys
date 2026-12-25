import { describe, expect, it } from "vitest";
import {
  answerField,
  formatRating,
  formatReviewAnswer,
  nextDigestAt,
  parseQuestionOptions,
  parseReviewAnswers,
  normalizeReviewTag,
  reviewDisplayName,
  reviewFlag,
  reviewTransparency,
} from "./review-rules.js";

describe("Bewertungen ohne Datenbank", () => {
  it("kürzt den Namen", () => {
    expect(reviewDisplayName("Erika Mustermann")).toBe("Erika M.");
    expect(reviewDisplayName("  anna   maria  schmidt ")).toBe("anna S.");
    expect(reviewDisplayName("Kai")).toBe("Kai");
    expect(reviewDisplayName("  ")).toBe("Kunde");
    expect(formatRating(4.36)).toBe("4,4");
    expect(formatRating(5)).toBe("5,0");
  });

  it("legt Schimpfwörter, Links und Adressen zur Prüfung vor – sonst nichts", () => {
    expect(reviewFlag("Toller Schal, sehr weich.")).toBeNull();
    expect(reviewFlag("Der Verkäufer ist ein Arschloch")).toBe("Schimpfwort");
    // Am Wortanfang zählt ein Treffer, mitten im Wort nicht
    expect(reviewFlag("So ein Arschlochverhalten")).toBe("Schimpfwort");
    expect(reviewFlag("Die Strandbitches-Tasche")).toBeNull();
    expect(reviewFlag("Mehr auf www.beispiel.de")).toBe("Link oder E-Mail-Adresse");
    expect(reviewFlag("Schreibt mir: a.b@example.com")).toBe("Link oder E-Mail-Adresse");
  });

  it("Pflichthinweis passt zu den Einstellungen und schließt Aussortieren nach Sternen aus", () => {
    const buyers = reviewTransparency({ whoCanReview: "buyers", publish: "instant" });
    expect(buyers[0]).toMatch(/^Bewerten können nur Kundinnen und Kunden/);
    expect(buyers[1]).toBe("Bewertungen erscheinen nach der Bestätigung sofort.");
    expect(buyers[2]).toMatch(/unabhängig von der Sternezahl/);
    const all = reviewTransparency({ whoCanReview: "everyone", publish: "review" });
    expect(all[0]).toMatch(/„Verifizierter Kauf“/);
    expect(all[1]).toBe("Wir sehen jede Bewertung vor der Veröffentlichung an.");
    expect(all).toHaveLength(3);
    // Übernommene Bewertungen auf der Seite: Quelle nennen, einmal je Quelle
    const moved = reviewTransparency({ whoCanReview: "buyers", publish: "instant" }, [
      "Judge.me",
      "Judge.me",
    ]);
    expect(moved).toHaveLength(4);
    expect(moved[3]).toMatch(/früheren Shop \(Judge\.me\)/);
    // Shopbewertungen (R4): Kauf im Shop statt des Artikels
    const shop = reviewTransparency({ whoCanReview: "buyers", publish: "instant" }, [], "shop");
    expect(shop[0]).toMatch(/die bei uns bestellt haben/);
    expect(shop[2]).toMatch(/ohne Bezug zum Einkauf\.$/);
  });

  it("Schlagworte: getrimmt, Leerraum zusammengefasst, höchstens 30 Zeichen", () => {
    expect(normalizeReviewTag("  Größe   passt ")).toBe("Größe passt");
    expect(normalizeReviewTag("   ")).toBeNull();
    expect(normalizeReviewTag("x".repeat(31))).toBeNull();
  });

  it("Tagesübersicht um 18 Uhr deutscher Zeit – im Sommer und im Winter", () => {
    // Winter (MEZ, UTC+1): 18 Uhr = 17 Uhr UTC
    expect(nextDigestAt(new Date("2026-11-01T09:00:00Z")).toISOString()).toBe(
      "2026-11-01T17:00:00.000Z",
    );
    // Nach 18 Uhr: am nächsten Tag
    expect(nextDigestAt(new Date("2026-11-01T17:00:00Z")).toISOString()).toBe(
      "2026-11-02T17:00:00.000Z",
    );
    // Sommer (MESZ, UTC+2): 18 Uhr = 16 Uhr UTC
    expect(nextDigestAt(new Date("2026-07-10T15:59:00Z")).toISOString()).toBe(
      "2026-07-10T16:00:00.000Z",
    );
    // Kurz vor Mitternacht deutscher Zeit, aber noch am Vortag in UTC
    expect(nextDigestAt(new Date("2026-07-10T22:30:00Z")).toISOString()).toBe(
      "2026-07-11T16:00:00.000Z",
    );
  });

  it("eigene Fragen: Auswahl nur aus den Optionen, Skala 0–10, Pflicht und freiwillig", () => {
    const questions = [
      {
        id: "a",
        kind: "choice" as const,
        label: "Passform",
        options: ["Zu klein", "Passt"],
        required: true,
      },
      { id: "b", kind: "scale" as const, label: "Empfehlen", options: [], required: false },
      { id: "c", kind: "text" as const, label: "Alter", options: [], required: false },
    ];
    expect(
      parseReviewAnswers(questions, {
        [answerField("a")]: " Passt ",
        [answerField("b")]: "10",
        [answerField("c")]: "",
      }),
    ).toEqual({
      answers: [
        { questionId: "a", value: "Passt" },
        { questionId: "b", value: "10" },
      ],
      errors: {},
    });
    const bad = parseReviewAnswers(questions, {
      [answerField("b")]: "11",
      [answerField("c")]: "x".repeat(121),
    });
    expect(bad.answers).toEqual([]);
    expect(bad.errors).toEqual({
      frage_a: "Bitte beantworte „Passform“.",
      frage_b: "Bitte einen Wert von 0 bis 10 wählen.",
      frage_c: "Höchstens 120 Zeichen.",
    });
    expect(parseReviewAnswers(questions, { frage_a: "Riesig" }).errors.frage_a).toBe(
      "Bitte eine der Antworten wählen.",
    );
    expect(formatReviewAnswer("scale", "8")).toBe("8 von 10");
    expect(parseQuestionOptions(" Zu klein \n\nzu klein\nPasst  genau\r\n")).toEqual([
      "Zu klein",
      "Passt genau",
    ]);
  });
});
