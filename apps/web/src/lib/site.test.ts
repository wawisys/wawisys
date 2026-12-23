import { describe, expect, it } from "vitest";
import { FAQ, FOOTER, LINKS, NAV } from "./site";
import { nextTab } from "./tabs";

describe("Header", () => {
  it("verlinkt die sechs Bereiche in fester Reihenfolge", () => {
    expect(NAV.map((n) => n.label)).toEqual([
      "Funktionen",
      "Umzug",
      "Claude",
      "Apps",
      "Preise",
      "Blog",
    ]);
    expect(NAV.find((n) => n.label === "Blog")?.href).toBe("/blog");
    expect(NAV.find((n) => n.label === "Apps")?.href).toBe("/apps");
  });

  it("führt Anmelden und Registrieren zur Admin-App", () => {
    expect(LINKS.login).toBe("https://app.wawisys.com/login");
    expect(LINKS.signup).toBe("https://app.wawisys.com/registrieren");
  });
});

describe("FAQ", () => {
  it("hat acht Fragen, jede mit Antwort", () => {
    expect(FAQ).toHaveLength(8);
    for (const item of FAQ) {
      expect(item.q.endsWith("?")).toBe(true);
      expect(item.a.length).toBeGreaterThan(0);
    }
  });

  it("nennt die Zahlungsanbieter, die es gibt", () => {
    const payments = FAQ.find((item) => item.q === "Welche Zahlarten gibt es?");
    for (const name of [/Mollie/, /PayPal/, /Stripe/, /Vorkasse/, /Rechnung/])
      expect(payments?.a).toMatch(name);
    expect(payments?.a).not.toMatch(/folgen/);
  });
});

describe("Footer", () => {
  it("verlinkt Impressum, Datenschutz, AGB, AVV und Unterauftragsverarbeiter", () => {
    const legal = FOOTER.find((col) => col.title === "Rechtliches")?.links.map((l) => l.href);
    expect(legal).toEqual([
      "/impressum",
      "/datenschutz",
      "/agb",
      "/avv",
      "/unterauftragsverarbeiter",
    ]);
  });
});

describe("Tabs", () => {
  it("Pfeiltasten wechseln im Kreis", () => {
    expect(nextTab("ArrowRight", 0, 4)).toBe(1);
    expect(nextTab("ArrowRight", 3, 4)).toBe(0);
    expect(nextTab("ArrowLeft", 0, 4)).toBe(3);
  });

  it("Pos1 und Ende springen, andere Tasten nicht", () => {
    expect(nextTab("Home", 2, 4)).toBe(0);
    expect(nextTab("End", 0, 4)).toBe(3);
    expect(nextTab("Enter", 1, 4)).toBeNull();
  });
});
