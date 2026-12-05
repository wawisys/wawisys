import { describe, expect, it } from "vitest";
import { avvDocument, LEGAL_VERSIONS, OPERATOR, SUBPROCESSORS, versionLabel } from "./index";

describe("Rechtstexte", () => {
  it("Betreiber ist die Studio Luy UG", () => {
    expect(OPERATOR.name).toBe("Studio Luy UG (haftungsbeschränkt)");
    expect(OPERATOR.registernummer).toBe("HRB 195975");
  });

  it("AVV deckt die Pflichtinhalte nach Art. 28 Abs. 3 DSGVO ab", () => {
    const text = JSON.stringify(avvDocument());
    for (const topic of [
      "Weisung",
      "Vertraulichkeit",
      "Art. 32",
      "Unterauftragsverarbeiter",
      "Art. 15 bis 22",
      "Art. 32 bis 36",
      "Löschung",
      "Kontrolle",
    ]) {
      expect(text).toContain(topic);
    }
    expect(text).not.toContain("e.K.");
  });

  it("AVV fürs PDF nennt den Händler und alle Unterauftragsverarbeiter", () => {
    const doc = avvDocument({
      name: "Nordfaden GmbH",
      address: ["Hafenweg 1", "", "20457 Hamburg"],
    });
    expect(doc.parties[0]).toContain("Nordfaden GmbH, Hafenweg 1, 20457 Hamburg");
    const annex = doc.annexes.at(-1)!;
    expect(annex.items).toHaveLength(SUBPROCESSORS.length);
  });

  it("Stand als Datum", () => {
    expect(versionLabel(LEGAL_VERSIONS.terms)).toBe("27. Oktober 2026");
  });
});
