import { describe, expect, it } from "vitest";
import { imprintLines, parseLegalText, withdrawalTemplate } from "./legal-rules.js";

const company = {
  legalName: "nordfaden GmbH",
  street: "Werkstr. 5",
  postalCode: "20095",
  city: "Hamburg",
  country: "DE",
  email: "shop@nordfaden.test",
  phone: null,
  vatId: "DE123456789",
  taxNumber: null,
};

describe("Rechtstexte", () => {
  it("setzt Firmendaten und die Online-Widerrufsfunktion ins Muster", () => {
    const text = withdrawalTemplate(company, "https://nordfaden.wawisys.com/vertrag-widerrufen");
    expect(text).toContain(
      "(nordfaden GmbH, Werkstr. 5, 20095 Hamburg, E-Mail: shop@nordfaden.test)",
    );
    expect(text).toContain(
      "Sie können Ihr Widerrufsrecht auch online unter https://nordfaden.wawisys.com/vertrag-widerrufen ausüben.",
    );
    expect(text).toContain("## Muster-Widerrufsformular");
  });

  it("Impressum ohne leere Doppelzeilen", () => {
    expect(imprintLines(company)).toEqual([
      "nordfaden GmbH",
      "Werkstr. 5",
      "20095 Hamburg",
      "",
      "E-Mail: shop@nordfaden.test",
      "Umsatzsteuer-Identifikationsnummer nach § 27a UStG: DE123456789",
    ]);
  });

  it("zerlegt Text in Überschriften, Absätze und Listen", () => {
    expect(parseLegalText("# Titel\n\nZeile 1\nZeile 2\n- a\n- b\n\n## Teil\nText")).toEqual([
      { type: "h1", text: "Titel" },
      { type: "p", text: "Zeile 1\nZeile 2" },
      { type: "ul", items: ["a", "b"] },
      { type: "h2", text: "Teil" },
      { type: "p", text: "Text" },
    ]);
  });
});
