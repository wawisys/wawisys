import { z } from "zod";

/*
 * Kundenformular → CustomerInput. Adressen sind optional; wer eine anfängt, muss Straße, PLZ und
 * Ort angeben. PLZ je Land geprüft (DE 5 Ziffern, AT/CH 4), andere Länder nur auf Länge.
 */

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

const POSTAL: Record<string, RegExp> = {
  DE: /^\d{5}$/,
  AT: /^\d{4}$/,
  CH: /^\d{4}$/,
  LI: /^\d{4}$/,
  NL: /^\d{4} ?[A-Z]{2}$/,
};

export function isValidPostalCode(country: string, code: string): boolean {
  const pattern = POSTAL[country];
  return pattern ? pattern.test(code) : code.length >= 2 && code.length <= 10;
}

const addressSchema = z
  .object({
    name: z.string().trim().max(120),
    company: z.string().trim().max(120),
    street: z.string().trim().max(120),
    street2: z.string().trim().max(120),
    postalCode: z.string().trim().toUpperCase().max(10),
    city: z.string().trim().max(80),
    country: z.string().trim().toUpperCase().length(2, "Ländercode mit zwei Buchstaben, z. B. DE."),
  })
  .superRefine((a, ctx) => {
    const touched = [a.name, a.company, a.street, a.street2, a.postalCode, a.city].some(
      (v) => v !== "",
    );
    if (!touched) return;
    if (!a.street) ctx.addIssue({ code: "custom", path: ["street"], message: "Straße fehlt." });
    if (!a.city) ctx.addIssue({ code: "custom", path: ["city"], message: "Ort fehlt." });
    if (!isValidPostalCode(a.country, a.postalCode)) {
      ctx.addIssue({ code: "custom", path: ["postalCode"], message: "PLZ passt nicht zum Land." });
    }
  })
  .transform((a) => {
    const touched = [a.name, a.company, a.street, a.street2, a.postalCode, a.city].some(
      (v) => v !== "",
    );
    if (!touched) return null;
    return {
      name: a.name,
      ...(a.company ? { company: a.company } : {}),
      street: a.street,
      ...(a.street2 ? { street2: a.street2 } : {}),
      postalCode: a.postalCode,
      city: a.city,
      country: a.country,
    };
  });

export const customerSchema = z
  .object({
    email: z
      .union([z.literal(""), z.email("Bitte eine gültige E-Mail-Adresse eingeben.")])
      .transform((v) => (v === "" ? null : v.toLowerCase())),
    firstName: z.string().trim().max(80),
    lastName: z.string().trim().max(80),
    company: optional(120),
    phone: optional(40),
    billing: addressSchema,
    differentShipping: z.boolean(),
    shipping: addressSchema,
    note: z.string().trim().max(2000),
  })
  .superRefine((c, ctx) => {
    if (!c.email && !c.lastName && !c.company) {
      ctx.addIssue({
        code: "custom",
        path: ["lastName"],
        message: "Bitte Nachname, Firma oder E-Mail angeben.",
      });
    }
  })
  .transform((c) => ({
    email: c.email,
    firstName: c.firstName,
    lastName: c.lastName,
    company: c.company,
    phone: c.phone,
    billingAddress: c.billing,
    shippingAddress: c.differentShipping ? c.shipping : null,
    note: c.note,
  }));

export type CustomerFormInput = z.input<typeof customerSchema>;

const ADDRESS_FIELDS = [
  "name",
  "company",
  "street",
  "street2",
  "postalCode",
  "city",
  "country",
] as const;

/** FormData → Rohobjekt für das Schema (Felder billing.street usw.) */
export function customerFromForm(form: FormData): CustomerFormInput {
  const text = (name: string) => String(form.get(name) ?? "");
  const address = (prefix: string) =>
    Object.fromEntries(
      ADDRESS_FIELDS.map((f) => [f, text(`${prefix}.${f}`) || (f === "country" ? "DE" : "")]),
    ) as CustomerFormInput["billing"];
  return {
    email: text("email"),
    firstName: text("firstName"),
    lastName: text("lastName"),
    company: text("company"),
    phone: text("phone"),
    billing: address("billing"),
    differentShipping: form.get("differentShipping") === "on",
    shipping: address("shipping"),
    note: text("note"),
  };
}
