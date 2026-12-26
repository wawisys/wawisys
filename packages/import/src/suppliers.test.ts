import { describe, expect, it } from "vitest";
import { suggestSupplierMapping } from "./supplier-fields.js";
import { parseCountry, parseLeadTime, parseSupplierRows } from "./suppliers.js";

const headers = ["Lieferant", "E-Mail", "Kundennr.", "PLZ", "Ort", "Land", "Lieferzeit", "Aktiv"];

describe("Lieferanten per Datei (K6)", () => {
  it("erkennt deutsche Spaltennamen", () => {
    expect(suggestSupplierMapping(headers)).toEqual({
      name: 0,
      email: 1,
      customerNumber: 2,
      postalCode: 3,
      city: 4,
      country: 5,
      leadTimeDays: 6,
      active: 7,
    });
    expect(suggestSupplierMapping(["Firma", "Ansprechpartner", "Telefon", "Straße"])).toEqual({
      name: 0,
      contactName: 1,
      phone: 2,
      street: 3,
    });
  });

  it("liest Land und Lieferzeit", () => {
    expect(parseCountry("at")).toBe("AT");
    expect(parseCountry("Deutschland")).toBe("DE");
    expect(parseCountry("Österreich")).toBe("AT");
    expect(parseCountry("Atlantis")).toBeNull();
    expect(parseLeadTime("14")).toBe(14);
    expect(parseLeadTime("3 Tage")).toBe(3);
    expect(parseLeadTime("1 Tag")).toBe(1);
    expect(parseLeadTime("999")).toBeNull();
    expect(parseLeadTime("zwei Wochen")).toBeNull();
  });

  it("prüft Zeilen, lässt fehlerhafte aus und leere Zellen weg", () => {
    const mapping = suggestSupplierMapping(headers);
    const { rows, problems } = parseSupplierRows(
      {
        headers,
        rows: [
          [
            "  Röstwerk   GmbH ",
            "Bestellung@Roestwerk.de",
            "K-123",
            "20095",
            "Hamburg",
            "Deutschland",
            "5 Tage",
            "ja",
          ],
          ["Teehaus", "", "", "", "", "", "", ""],
          ["Kaputt", "keine-mail", "", "", "", "Atlantis", "999", "vielleicht"],
          ["", "", "", "", "", "", "", ""],
          ["", "ohne@name.de", "", "", "", "", "", ""],
          ["röstwerk gmbh", "", "", "", "", "", "", "nein"],
        ],
      },
      mapping,
    );
    expect(rows).toEqual([
      {
        line: 2,
        name: "Röstwerk GmbH",
        email: "bestellung@roestwerk.de",
        customerNumber: "K-123",
        postalCode: "20095",
        city: "Hamburg",
        country: "DE",
        leadTimeDays: 5,
        active: true,
      },
      { line: 3, name: "Teehaus" },
    ]);
    expect(problems).toEqual([
      {
        line: 4,
        message:
          "E-Mail „keine-mail“ ist keine gültige Adresse. Land „Atlantis“ unbekannt – bitte den Ländercode angeben, z. B. DE. Lieferzeit „999“: ganze Tage von 0 bis 365. Aktiv „vielleicht“: bitte ja oder nein.",
      },
      { line: 6, message: "Name fehlt." },
      { line: 7, message: "„röstwerk gmbh“ steht schon in Zeile 2." },
    ]);
  });

  it("meldet zu lange Angaben", () => {
    const { rows, problems } = parseSupplierRows(
      { headers: ["Name", "PLZ"], rows: [["A", "1".repeat(21)]] },
      { name: 0, postalCode: 1 },
    );
    expect(rows).toEqual([]);
    expect(problems).toEqual([{ line: 2, message: "PLZ hat mehr als 20 Zeichen." }]);
  });
});
