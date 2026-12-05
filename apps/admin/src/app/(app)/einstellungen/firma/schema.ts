import { z } from "zod";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

/** IBAN-Prüfsumme nach ISO 13616 (mod 97). */
export function isValidIban(value: string): boolean {
  const iban = value.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const digits = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

export const companySchema = z.object({
  legalName: z.string().trim().min(2, "Bitte den Firmennamen angeben.").max(160),
  street: optional(160),
  postalCode: optional(16),
  city: optional(120),
  country: z.string().trim().length(2, "Ländercode mit zwei Buchstaben, z. B. DE.").toUpperCase(),
  email: z
    .union([z.literal(""), z.email("Bitte eine gültige E-Mail-Adresse eingeben.")])
    .transform((v) => (v === "" ? null : v.toLowerCase())),
  phone: optional(40),
  vatId: z
    .string()
    .trim()
    .toUpperCase()
    .transform((v) => v.replace(/\s+/g, ""))
    .refine((v) => v === "" || /^[A-Z]{2}[A-Z0-9]{2,13}$/.test(v), "USt-ID im Format DE123456789.")
    .transform((v) => (v === "" ? null : v)),
  taxNumber: optional(40),
  bankAccountHolder: optional(160),
  iban: z
    .string()
    .trim()
    .refine((v) => v === "" || isValidIban(v), "Die IBAN ist nicht gültig.")
    .transform((v) => (v === "" ? null : v.replace(/\s+/g, "").toUpperCase())),
  bic: z
    .string()
    .trim()
    .toUpperCase()
    .refine(
      (v) => v === "" || /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v),
      "Die BIC ist nicht gültig.",
    )
    .transform((v) => (v === "" ? null : v)),
  smallBusiness: z.boolean(),
});

export type CompanyInput = z.input<typeof companySchema>;
