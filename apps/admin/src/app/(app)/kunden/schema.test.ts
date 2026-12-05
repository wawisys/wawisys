import { describe, expect, it } from "vitest";
import { customerSchema, isValidPostalCode, type CustomerFormInput } from "./schema";

const empty = {
  name: "",
  company: "",
  street: "",
  street2: "",
  postalCode: "",
  city: "",
  country: "DE",
};
const base: CustomerFormInput = {
  email: "Erika@Example.DE",
  firstName: "Erika",
  lastName: "Mustermann",
  company: "",
  phone: "",
  billing: {
    ...empty,
    name: "Erika Mustermann",
    street: "Heidestraße 17",
    postalCode: "51147",
    city: "Köln",
  },
  differentShipping: false,
  shipping: empty,
  note: "",
};

describe("customerSchema", () => {
  it("normalisiert und lässt leere Lieferadresse weg", () => {
    const c = customerSchema.parse(base);
    expect(c.email).toBe("erika@example.de");
    expect(c.billingAddress).toEqual({
      name: "Erika Mustermann",
      street: "Heidestraße 17",
      postalCode: "51147",
      city: "Köln",
      country: "DE",
    });
    expect(c.shippingAddress).toBeNull();
    expect(c.company).toBeNull();
  });

  it("leere Adresse ist erlaubt, halbe nicht", () => {
    expect(customerSchema.parse({ ...base, billing: empty }).billingAddress).toBeNull();
    const half = customerSchema.safeParse({ ...base, billing: { ...empty, city: "Köln" } });
    expect(half.success).toBe(false);
  });

  it("prüft PLZ je Land", () => {
    expect(isValidPostalCode("DE", "51147")).toBe(true);
    expect(isValidPostalCode("DE", "5114")).toBe(false);
    expect(isValidPostalCode("AT", "1010")).toBe(true);
    expect(isValidPostalCode("NL", "1012 AB")).toBe(true);
    expect(isValidPostalCode("FR", "75001")).toBe(true);
  });

  it("braucht Nachname, Firma oder E-Mail", () => {
    expect(
      customerSchema.safeParse({ ...base, email: "", lastName: "", firstName: "Nur Vorname" })
        .success,
    ).toBe(false);
    expect(
      customerSchema.safeParse({ ...base, email: "", lastName: "", company: "Firma" }).success,
    ).toBe(true);
  });
});
