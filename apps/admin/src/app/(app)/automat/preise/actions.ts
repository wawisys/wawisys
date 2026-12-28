"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  applyPriceSuggestions,
  deletePriceRule,
  PriceError,
  savePriceRule,
  undoPriceChange,
  withTenant,
} from "@wawisys/db";
import {
  PRICE_RULE_LIMITS,
  PRICE_RULE_LABELS,
  type PriceRuleValues,
} from "@wawisys/db/price-rules";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";

/*
 * Preisvorschläge (KI Automat Sprint 8): Freigabe und Rückgängig brauchen Freigaberecht und das
 * Recht, Artikel zu ändern; die Regeln ändert nur, wer den Automaten einstellt (Inhaber).
 */

export type PriceState = { error?: string; saved?: string };

function done() {
  revalidatePath("/automat/preise");
  revalidatePath("/artikel", "layout");
}

async function run(tenantId: string, fn: Parameters<typeof withTenant>[2]) {
  try {
    await withTenant(db, tenantId, fn);
    return null;
  } catch (error) {
    if (error instanceof PriceError) return error.message;
    throw error;
  }
}

const pickSchema = z
  .string()
  .regex(/^[0-9a-f-]{36}:\d+$/, "Ungültige Auswahl.")
  .transform((v) => {
    const [variantId, price] = v.split(":");
    return { variantId: variantId!, newPrice: Number(price) };
  });

/** Ausgewählte übernehmen – oder nur eine Zeile („only“ vom Knopf der Zeile) */
export async function applyPricesAction(_prev: PriceState, form: FormData): Promise<PriceState> {
  const context = await requirePermission("automations:approve");
  if (!allowed(context, "products:write"))
    return { error: "Dir fehlt das Recht, Artikel zu ändern." };
  const only = form.get("only");
  const raw = only ? [only] : form.getAll("pick");
  const picks = z.array(pickSchema).safeParse(raw.map(String));
  if (!picks.success) return { error: "Die Auswahl konnte nicht gelesen werden. Bitte neu laden." };
  if (picks.data.length === 0) return { error: "Bitte mindestens einen Vorschlag wählen." };
  const error = await run(context.tenant.tenantId, (tx) =>
    applyPriceSuggestions(tx, context.tenant.tenantId, picks.data, {
      userId: context.session.user.id,
    }),
  );
  if (error) return { error };
  done();
  return {
    saved:
      picks.data.length === 1 ? "Preis übernommen." : `${picks.data.length} Preise übernommen.`,
  };
}

export async function undoPriceAction(_prev: PriceState, form: FormData): Promise<PriceState> {
  const context = await requirePermission("automations:approve");
  if (!allowed(context, "products:write"))
    return { error: "Dir fehlt das Recht, Artikel zu ändern." };
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Preisänderung nicht gefunden." };
  const error = await run(context.tenant.tenantId, (tx) =>
    undoPriceChange(tx, id.data, { userId: context.session.user.id }),
  );
  if (error) return { error };
  done();
  return { saved: "Alter Preis ist zurück." };
}

const KEYS = Object.keys(PRICE_RULE_LIMITS) as (keyof PriceRuleValues)[];

/** Ganze Zahl in den Grenzen der Regel, Meldung mit dem Feldnamen */
function ruleNumber(key: keyof PriceRuleValues) {
  const [min, max] = PRICE_RULE_LIMITS[key];
  const message = `${PRICE_RULE_LABELS[key]}: ganze Zahl von ${min} bis ${max}.`;
  return z.coerce
    .number({ error: message })
    .int({ error: message })
    .min(min, { error: message })
    .max(max, { error: message });
}

const ruleSchema = z.object({
  categoryId: z.union([z.literal(""), z.uuid("Kategorie nicht gefunden.")]),
  minMarginPercent: ruleNumber("minMarginPercent"),
  stepPercent: ruleNumber("stepPercent"),
  minGapDays: ruleNumber("minGapDays"),
  lowerCoverageDays: ruleNumber("lowerCoverageDays"),
  idleDays: ruleNumber("idleDays"),
  raiseBufferDays: ruleNumber("raiseBufferDays"),
  raiseMinSales: ruleNumber("raiseMinSales"),
});

export async function savePriceRuleAction(_prev: PriceState, form: FormData): Promise<PriceState> {
  const { session, tenant } = await requirePermission("automations:write");
  const parsed = ruleSchema.safeParse({
    categoryId: String(form.get("categoryId") ?? ""),
    ...Object.fromEntries(KEYS.map((key) => [key, String(form.get(key) ?? "").trim()])),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Bitte prüfen." };
  const { categoryId, ...values } = parsed.data;
  const error = await run(tenant.tenantId, (tx) =>
    savePriceRule(tx, tenant.tenantId, categoryId || null, values, session.user.id),
  );
  if (error) return { error };
  done();
  return { saved: "Regel gespeichert." };
}

export async function deletePriceRuleAction(
  _prev: PriceState,
  form: FormData,
): Promise<PriceState> {
  const { tenant } = await requirePermission("automations:write");
  const id = z.uuid().safeParse(form.get("categoryId"));
  if (!id.success) return { error: "Kategorie nicht gefunden." };
  await withTenant(db, tenant.tenantId, (tx) => deletePriceRule(tx, id.data));
  done();
  return { saved: "Abweichung entfernt – es gilt der Standard." };
}
