"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  BatchError,
  bookStock,
  endBatchOffer,
  OfferError,
  startBatchOffer,
  NegativeStockError,
  SetStockError,
  setMinStock,
  setStockBin,
  setBatchTracked,
  setBatchBestBefore,
  writeOffBatch,
  sendBatchRecall,
  setBatchBlocked,
  transferStock,
  withTenant,
  schema,
  eq,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { redirect } from "next/navigation";
import { parseBestBefore } from "@wawisys/db/batches";
import { EXPIRY_TYPES, type ExpiryType } from "@wawisys/db/catalog";
import { bookingSchema, transferSchema, type BookingInput, type TransferInput } from "./rules";

export type BookingResult = { ok: true; onHand: number } | { ok: false; error: string };

export async function bookStockAction(input: BookingInput): Promise<BookingResult> {
  const { session, tenant } = await requirePermission("stock:write");
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    const onHand = await withTenant(db, tenant.tenantId, async (tx) => {
      // Chargenpflicht (M2): Wareneingang nur mit Charge
      if (parsed.data.reason === "receipt" && !parsed.data.batch) {
        const [row] = await tx
          .select({ tracked: schema.products.batchTracked })
          .from(schema.variants)
          .innerJoin(schema.products, eq(schema.products.id, schema.variants.productId))
          .where(eq(schema.variants.id, parsed.data.variantId));
        if (row?.tracked) throw new BatchError("Bitte die Charge angeben (Chargenpflicht).");
      }
      return bookStock(tx, tenant.tenantId, { ...parsed.data, userId: session.user.id });
    });
    revalidatePath("/lager");
    revalidatePath("/artikel", "layout");
    revalidatePath("/");
    return { ok: true, onHand };
  } catch (error) {
    if (error instanceof NegativeStockError) {
      return { ok: false, error: "So viel ist nicht auf Lager – der Bestand würde negativ." };
    }
    if (error instanceof SetStockError || error instanceof BatchError)
      return { ok: false, error: error.message };
    throw error;
  }
}

export async function transferStockAction(input: TransferInput): Promise<BookingResult> {
  const { session, tenant } = await requirePermission("stock:write");
  const parsed = transferSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      transferStock(tx, tenant.tenantId, { ...parsed.data, userId: session.user.id }),
    );
  } catch (error) {
    if (error instanceof NegativeStockError)
      return { ok: false, error: "So viel liegt nicht im Ausgangslager." };
    if (error instanceof BatchError) return { ok: false, error: error.message };
    throw error;
  }
  revalidatePath("/lager");
  revalidatePath("/artikel", "layout");
  revalidatePath("/");
  return { ok: true, onHand: 0 };
}

const minStockSchema = z.object({
  variantId: z.uuid(),
  minStock: z.union([z.literal(""), z.coerce.number().int().min(0).max(1_000_000)]),
});

export async function setMinStockAction(variantId: string, value: string): Promise<boolean> {
  const { tenant } = await requirePermission("stock:write");
  const parsed = minStockSchema.safeParse({ variantId, minStock: value.trim() });
  if (!parsed.success) return false;
  const minStock = parsed.data.minStock === "" ? null : parsed.data.minStock;
  await withTenant(db, tenant.tenantId, (tx) => setMinStock(tx, parsed.data.variantId, minStock));
  revalidatePath("/lager");
  revalidatePath("/");
  return true;
}

const binSchema = z.object({
  variantId: z.uuid(),
  warehouseId: z.uuid(),
  bin: z.string().trim().max(40, "Höchstens 40 Zeichen."),
});

/** Lagerplatz (M1) setzen; leer entfernt ihn */
export async function setBinAction(
  variantId: string,
  warehouseId: string,
  bin: string,
): Promise<boolean> {
  const { tenant } = await requirePermission("stock:write");
  const parsed = binSchema.safeParse({ variantId, warehouseId, bin });
  if (!parsed.success) return false;
  await withTenant(db, tenant.tenantId, (tx) => setStockBin(tx, tenant.tenantId, parsed.data));
  revalidatePath("/lager");
  return true;
}

/* Chargen und MHD (Phase M2) */

export type BatchFormState = { error?: string; saved?: string };

/** Chargenpflicht am Artikel (gilt für alle Varianten) */
export async function setBatchTrackedAction(
  _prev: BatchFormState,
  form: FormData,
): Promise<BatchFormState> {
  const { tenant } = await requirePermission("stock:write");
  const productId = z.uuid().safeParse(form.get("productId"));
  if (!productId.success) return { error: "Artikel nicht gefunden." };
  const tracked = form.get("tracked") === "on";
  const showBestBefore = form.get("showBestBefore") === "on";
  const expiryType = z
    .enum(Object.keys(EXPIRY_TYPES) as [ExpiryType, ...ExpiryType[]])
    .safeParse(form.get("expiryType") ?? "best_before");
  if (!expiryType.success) return { error: "Art des Datums ist ungültig." };
  await withTenant(db, tenant.tenantId, (tx) =>
    setBatchTracked(tx, productId.data, tracked, showBestBefore, expiryType.data),
  );
  revalidatePath("/lager", "layout");
  return {
    saved: tracked
      ? "Chargenpflicht an: Wareneingänge brauchen jetzt Charge und MHD."
      : "Chargenpflicht aus. Vorhandene Chargen bleiben und werden weiter nach MHD verbraucht.",
  };
}

/** MHD einer Charge korrigieren */
export async function setBestBeforeAction(
  _prev: BatchFormState,
  form: FormData,
): Promise<BatchFormState> {
  const { tenant } = await requirePermission("stock:write");
  const batchId = z.uuid().safeParse(form.get("batchId"));
  if (!batchId.success) return { error: "Charge nicht gefunden." };
  const bestBefore = parseBestBefore(String(form.get("bestBefore") ?? ""));
  if (bestBefore === "invalid") return { error: "MHD bitte als Datum, z. B. 31.12.2027." };
  try {
    await withTenant(db, tenant.tenantId, (tx) => setBatchBestBefore(tx, batchId.data, bestBefore));
  } catch (error) {
    if (error instanceof BatchError) return { error: error.message };
    throw error;
  }
  revalidatePath("/lager", "layout");
  return { saved: "MHD gespeichert." };
}

/** Restbestand einer Charge als Schwund ausbuchen */
export async function writeOffBatchAction(form: FormData): Promise<void> {
  const { session, tenant } = await requirePermission("stock:write");
  const batchId = z.uuid().safeParse(form.get("batchId"));
  if (!batchId.success) return;
  const back = String(form.get("back") ?? "");
  await withTenant(db, tenant.tenantId, (tx) =>
    writeOffBatch(tx, tenant.tenantId, batchId.data, {
      note: "MHD abgelaufen – ausgebucht",
      userId: session.user.id,
    }),
  );
  revalidatePath("/lager", "layout");
  revalidatePath("/artikel", "layout");
  revalidatePath("/");
  redirect(
    back.startsWith("/lager")
      ? `${back}${back.includes("?") ? "&" : "?"}ausgebucht=1`
      : "/lager/mhd?ausgebucht=1",
  );
}

/* Rückruf einer Charge (Sprint M3) */

const recallSchema = z.object({
  batchId: z.uuid("Charge nicht gefunden."),
  subject: z
    .string()
    .trim()
    .min(1, "Bitte gib einen Betreff an.")
    .max(200, "Der Betreff darf höchstens 200 Zeichen haben."),
  body: z
    .string()
    .trim()
    .min(1, "Bitte gib einen Text an.")
    .max(10_000, "Der Text darf höchstens 10.000 Zeichen haben."),
});

/**
 * Rückruf an die Käufer: Kunden anschreiben braucht „customers:write“ und „orders:read“, das
 * Sperren der Charge „stock:write“ – also Inhaber und Verwaltung.
 */
export async function sendRecallAction(
  _prev: BatchFormState,
  form: FormData,
): Promise<BatchFormState> {
  const context = await requirePermission("customers:write");
  if (!allowed(context, "stock:write") || !allowed(context, "orders:read"))
    return { error: "Einen Rückruf dürfen Inhaber und Verwaltung senden." };
  const parsed = recallSchema.safeParse({
    batchId: form.get("batchId"),
    subject: form.get("subject") ?? "",
    body: form.get("body") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  try {
    const result = await withTenant(db, context.tenant.tenantId, (tx) =>
      sendBatchRecall(tx, context.tenant.tenantId, parsed.data.batchId, {
        subject: parsed.data.subject,
        body: parsed.data.body,
        userId: context.session.user.id,
      }),
    );
    revalidatePath("/lager", "layout");
    revalidatePath("/artikel", "layout");
    return {
      saved: `Rückruf gesendet an ${result.recipients} ${result.recipients === 1 ? "Adresse" : "Adressen"}, die Charge ist gesperrt. Eine Kopie geht an dich.`,
    };
  } catch (error) {
    if (error instanceof BatchError) return { error: error.message };
    throw error;
  }
}

/** Charge sperren oder wieder freigeben (ohne Mail) */
export async function setBatchBlockedAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("stock:write");
  const batchId = z.uuid().safeParse(form.get("batchId"));
  if (!batchId.success) return;
  const blocked = form.get("blocked") === "1";
  await withTenant(db, tenant.tenantId, (tx) => setBatchBlocked(tx, batchId.data, blocked));
  revalidatePath("/lager", "layout");
  revalidatePath("/artikel", "layout");
}

/* Angebot je Charge (KI Automat Sprint 2) – der Preis sinkt, daher Recht „Artikel ändern“ */

const stepSchema = z.object({
  percent: z.coerce
    .number({ error: "Prozent als ganze Zahl" })
    .int("Prozent als ganze Zahl")
    .min(1, "Mindestens 1 %")
    .max(90, "Höchstens 90 %"),
  daysLeft: z.coerce
    .number({ error: "Tage als ganze Zahl" })
    .int("Tage als ganze Zahl")
    .min(0, "Tage ab 0")
    .max(3650, "Höchstens 3650 Tage")
    .nullable(),
});

export async function startOfferAction(
  _prev: BatchFormState,
  form: FormData,
): Promise<BatchFormState> {
  const { session, tenant } = await requirePermission("products:write");
  const batchId = z.uuid().safeParse(form.get("batchId"));
  if (!batchId.success) return { error: "Charge nicht gefunden." };
  const raw = [0, 1, 2, 3, 4].flatMap((i) => {
    const percent = String(form.get(`percent${i}`) ?? "").trim();
    const days = String(form.get(`days${i}`) ?? "").trim();
    if (!percent) return [];
    return [{ percent, daysLeft: i === 0 || !days ? null : days }];
  });
  if (raw.length === 0) return { error: "Mindestens eine Stufe mit Prozent angeben." };
  const steps = z.array(stepSchema).safeParse(raw);
  if (!steps.success) return { error: steps.error.issues[0]?.message ?? "Ungültige Stufen." };
  const endDays = z.coerce
    .number({ error: "Ende in Tagen als ganze Zahl" })
    .int("Ende in Tagen als ganze Zahl")
    .min(0, "Ende ab 0 Tagen vor dem MHD")
    .max(180, "Ende höchstens 180 Tage vor dem MHD")
    .safeParse(form.get("endDays"));
  if (!endDays.success) return { error: endDays.error.issues[0]?.message ?? "Ungültiges Ende." };
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      startBatchOffer(tx, tenant.tenantId, {
        batchId: batchId.data,
        steps: steps.data,
        endDays: endDays.data,
        userId: session.user.id,
      }),
    );
  } catch (error) {
    if (error instanceof OfferError) return { error: error.message };
    throw error;
  }
  revalidatePath("/lager", "layout");
  revalidatePath("/artikel", "layout");
  return { saved: "Angebot läuft – die Charge ist jetzt nur noch als Angebot im Shop." };
}

export async function endOfferAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const offerId = z.uuid().safeParse(form.get("offerId"));
  if (!offerId.success) return;
  await withTenant(db, tenant.tenantId, (tx) => endBatchOffer(tx, offerId.data));
  revalidatePath("/lager", "layout");
  revalidatePath("/artikel", "layout");
}
