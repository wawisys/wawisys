import { describe, expect, it } from "vitest";
import { companySchema, isValidIban } from "./schema";

describe("isValidIban", () => {
  it("prüft die Prüfsumme", () => {
    expect(isValidIban("DE89 3704 0044 0532 0130 00")).toBe(true);
    expect(isValidIban("DE89 3704 0044 0532 0130 01")).toBe(false);
    expect(isValidIban("kein iban")).toBe(false);
  });
});

describe("companySchema", () => {
  const base = {
    legalName: "Demo GmbH",
    street: "",
    postalCode: "",
    city: "",
    country: "de",
    email: "",
    phone: "",
    vatId: "de 123456789",
    taxNumber: "",
    bankAccountHolder: "",
    iban: "de89370400440532013000",
    bic: "",
    smallBusiness: false,
  };

  it("normalisiert Eingaben und macht leere Felder zu null", () => {
    const result = companySchema.parse(base);
    expect(result.country).toBe("DE");
    expect(result.vatId).toBe("DE123456789");
    expect(result.iban).toBe("DE89370400440532013000");
    expect(result.street).toBeNull();
    expect(result.email).toBeNull();
  });

  it("lehnt eine falsche USt-ID ab", () => {
    expect(companySchema.safeParse({ ...base, vatId: "123" }).success).toBe(false);
  });
});
