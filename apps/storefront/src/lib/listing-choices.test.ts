import { describe, expect, it } from "vitest";
import { listingChoices } from "./listing-choices";

const messer = { slug: "messer", name: "Mähroboter-Messer" };
const akku = { slug: "akku", name: "Mähroboter-Akku" };
const traits = [
  { category: akku, models: ["Husqvarna Automower 310", "Automower 310", "967 62 35-12"] },
  { category: messer, models: ["Husqvarna Automower 310"] },
  { category: messer, models: ["Husqvarna Automower 105"] },
  { category: null, models: [] },
];

describe("Filter der Artikelliste", () => {
  it("nur Modelle der Marke, ohne Marke im Namen, nach Zahl sortiert", () => {
    const { models, categories } = listingChoices(traits, {}, "Husqvarna");
    expect(models.map((m) => [m.name, m.count])).toEqual([
      ["Automower 105", 1],
      ["Automower 310", 2],
    ]);
    expect(categories.map((c) => [c.value, c.name, c.count])).toEqual([
      ["akku", "Mähroboter-Akku", 1],
      ["messer", "Mähroboter-Messer", 2],
    ]);
  });

  it("jede Gruppe zählt mit der Auswahl der anderen, Leeres fällt weg", () => {
    const { models, categories } = listingChoices(
      traits,
      { model: "Husqvarna Automower 105", category: "messer" },
      "Husqvarna",
    );
    expect(models.map((m) => [m.name, m.count])).toEqual([
      ["Automower 105", 1],
      ["Automower 310", 1],
    ]);
    expect(categories.map((c) => [c.name, c.count])).toEqual([["Mähroboter-Messer", 1]]);
  });

  it("ohne Marke alle Modelle", () => {
    expect(listingChoices(traits, {}).models).toHaveLength(4);
  });
});
