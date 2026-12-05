"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  atBerlinDay,
  createDiscountCode,
  deleteDiscountCode,
  DiscountError,
  parsePrice,
  setDiscountCodeActive,
  updateDiscountCode,
  withTenant,
} from "@wawisys/db";
import type { FormState } from "../../../(auth)/actions";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

// 01.01.2026, 00:00 in Berlin – liefert über atBerlinDay den Tagesbeginn jedes Tages (auch Sommerzeit)
const MIDNIGHT = new Date("2025-12-31T23:00:00Z");

function nextDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

const optionalCount = (message: string) =>
  z.string().transform((v, ctx) => {
    if (v.trim() === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 1_000_000) {
      ctx.addIssue({ code: "custom", message });
      return null;
    }
    return n;
  });

const optionalDay = z.string().transform((v, ctx) => {
  if (v.trim() === "") return null;
  if (!atBerlinDay(v, MIDNIGHT)) ctx.addIssue({ code: "custom", message: "Datum prüfen." });
  return v;
});

const schema = z
  .object({
    id: z.uuid().optional(),
    code: z
      .string()
      .trim()
      .transform((v) => v.replace(/\s+/g, "").toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9_-]{3,32}$/, "3–32 Zeichen: Buchstaben, Ziffern, - oder _.")),
    kind: z.enum(["percent", "amount", "free_shipping"], "Bitte eine Art wählen."),
    percent: z.string(),
    amount: z.string(),
    minSubtotal: z.string().transform((v, ctx) => {
      if (v.trim() === "") return null;
      const cents = parsePrice(v);
      if (cents === null)
        ctx.addIssue({ code: "custom", message: "Betrag wie 30 eingeben oder leer lassen." });
      return cents;
    }),
    startsOn: optionalDay,
    endsOn: optionalDay,
    usageLimit: optionalCount("Eine ganze Zahl ab 1 oder leer lassen."),
    perCustomerLimit: optionalCount("Eine ganze Zahl ab 1 oder leer lassen."),
    firstOrderOnly: z.boolean(),
    active: z.boolean(),
    subscriptionScope: z.enum(["first", "limited", "forever"]).catch("first"),
    subscriptionDeliveries: z.string(),
  })
  .transform((d, ctx) => {
    let value = 0;
    if (d.kind === "percent") {
      value = Number(d.percent.replace(",", "."));
      if (!Number.isInteger(value) || value < 1 || value > 100) {
        ctx.addIssue({
          code: "custom",
          path: ["percent"],
          message: "Ganze Prozent von 1 bis 100.",
        });
      }
    } else if (d.kind === "amount") {
      const cents = parsePrice(d.amount);
      if (cents === null || cents <= 0) {
        ctx.addIssue({ code: "custom", path: ["amount"], message: "Betrag wie 5 oder 4,90." });
      }
      value = cents ?? 0;
    }
    let deliveries: number | null = null;
    if (d.kind === "percent" && d.subscriptionScope === "limited") {
      deliveries = Number(d.subscriptionDeliveries);
      if (!Number.isInteger(deliveries) || deliveries < 2 || deliveries > 99) {
        ctx.addIssue({
          code: "custom",
          path: ["subscriptionDeliveries"],
          message: "Ganze Zahl von 2 bis 99.",
        });
      }
    }
    if (d.startsOn && d.endsOn && d.endsOn < d.startsOn) {
      ctx.addIssue({ code: "custom", path: ["endsOn"], message: "Das Ende liegt vor dem Beginn." });
    }
    return {
      id: d.id,
      input: {
        code: d.code,
        kind: d.kind,
        value,
        minSubtotal: d.minSubtotal,
        startsAt: d.startsOn ? atBerlinDay(d.startsOn, MIDNIGHT) : null,
        // „bis einschließlich“: Ende ist der Beginn des Folgetags
        endsAt: d.endsOn ? atBerlinDay(nextDay(d.endsOn), MIDNIGHT) : null,
        usageLimit: d.usageLimit,
        perCustomerLimit: d.perCustomerLimit,
        firstOrderOnly: d.firstOrderOnly,
        active: d.active,
        subscriptionScope: d.kind === "percent" ? d.subscriptionScope : ("first" as const),
        subscriptionDeliveries: deliveries,
      },
    };
  });

export async function saveDiscountCodeAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("discounts:write");
  const values = Object.fromEntries(
    [...form.entries()].filter((e): e is [string, string] => typeof e[1] === "string"),
  );
  const parsed = schema.safeParse({
    id: values.id || undefined,
    code: values.code ?? "",
    kind: values.kind,
    percent: values.percent ?? "",
    amount: values.amount ?? "",
    minSubtotal: values.minSubtotal ?? "",
    startsOn: values.startsOn ?? "",
    endsOn: values.endsOn ?? "",
    usageLimit: values.usageLimit ?? "",
    perCustomerLimit: values.perCustomerLimit ?? "",
    firstOrderOnly: values.firstOrderOnly === "on",
    active: values.active === "on",
    subscriptionScope: values.subscriptionScope ?? "first",
    subscriptionDeliveries: values.subscriptionDeliveries ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, error: "Bitte die markierten Felder prüfen.", values };
  }
  const { id, input } = parsed.data;
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      id ? updateDiscountCode(tx, id, input) : createDiscountCode(tx, tenant.tenantId, input),
    );
  } catch (error) {
    if (error instanceof DiscountError) return { error: error.message, values };
    throw error;
  }
  revalidatePath("/kunden/rabattcodes");
  redirect("/kunden/rabattcodes");
}

export async function toggleDiscountCodeAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("discounts:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const active = form.get("active") === "1";
  await withTenant(db, tenant.tenantId, (tx) => setDiscountCodeActive(tx, id.data, active));
  revalidatePath("/kunden/rabattcodes");
}

export async function deleteDiscountCodeAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { tenant } = await requirePermission("discounts:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Rabattcode nicht gefunden." };
  try {
    await withTenant(db, tenant.tenantId, (tx) => deleteDiscountCode(tx, id.data));
  } catch (error) {
    if (error instanceof DiscountError) return { error: error.message };
    throw error;
  }
  revalidatePath("/kunden/rabattcodes");
  redirect("/kunden/rabattcodes");
}
