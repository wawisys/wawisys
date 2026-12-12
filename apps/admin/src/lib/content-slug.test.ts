import { describe, expect, it } from "vitest";
import { keptSlug } from "./content-slug";

describe("keptSlug (Abgleich beim Seiten-Umzug)", () => {
  const original = "brandnooz-xxl-kindheitstraum-adventskalender-2026";

  it("nimmt beim ersten Import die volle alte Adresse", () => {
    expect(keptSlug(undefined, original)).toBe(original);
  });

  it("ersetzt die früher auf 40 Zeichen gekürzte Adresse durch die volle", () => {
    expect(keptSlug("brandnooz-xxl-kindheitstraum-adventskale", original)).toBe(original);
    expect(
      keptSlug(
        "brandnooz-xxl-wellness-adventskalender-2",
        "brandnooz-xxl-wellness-adventskalender-2026",
      ),
    ).toBe("brandnooz-xxl-wellness-adventskalender-2026");
  });

  it("behält eine Adresse, die der Händler geändert hat", () => {
    expect(keptSlug("kindheitstraum", original)).toBe("kindheitstraum");
    expect(keptSlug("brandnooz", original)).toBe("brandnooz");
  });
});
