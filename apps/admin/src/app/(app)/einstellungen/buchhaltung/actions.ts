"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { accountingProblems, saveAccountingSettings, withTenant } from "@wawisys/db";
import type { FormState } from "../../../(auth)/actions";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

const whole = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `${label}: bitte eine Zahl.` })
    .int(`${label}: bitte eine ganze Zahl.`)
    .min(min, `${label}: ${min}–${max}.`)
    .max(max, `${label}: ${min}–${max}.`);

const account = (label: string) =>
  z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{3,7}$/, `Erlöskonto ${label}: 4 bis 8 Ziffern.`)
    .transform(Number);

const schema = z.object({
  consultantNumber: whole("Beraternummer", 1001, 9999999),
  clientNumber: whole("Mandantennummer", 1, 99999),
  chart: z.enum(["SKR03", "SKR04"], { error: "Bitte SKR03 oder SKR04 wählen." }),
  accountLength: whole("Sachkontenlänge", 4, 8),
  fiscalYearStart: whole("Beginn des Wirtschaftsjahres", 1, 12),
  debtorMode: z.enum(["collective", "customer"], { error: "Bitte einen Debitor wählen." }),
  collectiveDebtor: whole("Sammeldebitor", 10000, 699999999),
  revenue19: account("19 %"),
  revenue7: account("7 %"),
  revenue0: account("Kleinunternehmer"),
});

/** Einstellungen → Buchhaltung speichern (Sprint H2) */
export async function saveAccountingAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { revenue19, revenue7, revenue0, ...rest } = parsed.data;
  const settings = { ...rest, revenueAccounts: { "19": revenue19, "7": revenue7, "0": revenue0 } };
  const problems = accountingProblems(settings);
  if (problems.length > 0) return { error: problems.join(" ") };
  await withTenant(db, tenant.tenantId, (tx) =>
    saveAccountingSettings(tx, tenant.tenantId, settings),
  );
  revalidatePath("/einstellungen/buchhaltung");
  return { notice: "Gespeichert." };
}
