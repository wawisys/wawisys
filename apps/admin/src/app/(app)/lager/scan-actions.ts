"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  BatchError,
  bookStock,
  defaultWarehouseId,
  eq,
  findVariantsByCode,
  listWarehouses,
  NegativeStockError,
  schema,
  SetStockError,
  warehouseStockFor,
  withTenant,
} from "@wawisys/db";
import { parseBestBefore } from "@wawisys/db/batches";
import { variantLabel } from "@wawisys/db/catalog";
import { db } from "@/lib/db";
import { cleanCode } from "@/lib/scan-codes";
import { requirePermission } from "@/lib/session";

/*
 * Scanner im Lager: Code nachschlagen, frei eingescannte Ware einbuchen (Wareneingang ohne
 * Bestellung) und gezählte Mengen als Inventur übernehmen. Alles in der eigenen Firma (RLS).
 */

export interface ScannedItem {
  variantId: string;
  title: string;
  sku: string;
  ean: string | null;
  batchTracked: boolean;
  /** Bestand im gewählten Lager */
  onHand: number;
}

export type LookupResult = { ok: true; item: ScannedItem } | { ok: false; error: string };

export async function lookupCodeAction(code: unknown, warehouseId: unknown): Promise<LookupResult> {
  const { tenant } = await requirePermission("stock:read");
  const clean = cleanCode(typeof code === "string" ? code : "");
  if (!clean) return { ok: false, error: "Kein Code erkannt." };
  const warehouse = z.uuid().safeParse(warehouseId);
  return withTenant(db, tenant.tenantId, async (tx) => {
    const found = await findVariantsByCode(tx, clean);
    if (found.length === 0) return { ok: false as const, error: `Unbekannter Code: ${clean}` };
    if (found.length > 1)
      return {
        ok: false as const,
        error: `Der Code ${clean} passt zu ${found.length} Artikeln – bitte die SKU scannen.`,
      };
    const v = found[0]!;
    if (v.isSet)
      return {
        ok: false as const,
        error: `${v.sku} ist ein Set ohne eigenen Bestand – bitte die Inhalte scannen.`,
      };
    const target = warehouse.success
      ? warehouse.data
      : await defaultWarehouseId(tx, tenant.tenantId);
    const stock = await warehouseStockFor(tx, [v.variantId]);
    const label = variantLabel(v.optionValues, v.productOptions);
    return {
      ok: true as const,
      item: {
        variantId: v.variantId,
        title: label ? `${v.productTitle} – ${label}` : v.productTitle,
        sku: v.sku,
        ean: v.ean,
        batchTracked: v.batchTracked,
        onHand: stock.get(v.variantId)?.get(target) ?? 0,
      },
    };
  });
}

export type BookResult = { ok: true; text: string } | { ok: false; error: string };

const receiptSchema = z.object({
  warehouseId: z.uuid().nullish(),
  note: z.string().trim().max(200).default(""),
  items: z
    .array(
      z.object({
        variantId: z.uuid(),
        quantity: z.number().int().min(1, "Menge mindestens 1.").max(100_000),
        batchNumber: z.string().trim().max(40, "Charge: höchstens 40 Zeichen.").default(""),
        bestBefore: z.string().trim().max(20).default(""),
      }),
    )
    .min(1, "Noch nichts gescannt.")
    .max(500, "Höchstens 500 Positionen auf einmal."),
});

/** Wareneingang ohne Bestellung: alles in einem Rutsch – klappt eine Zeile nicht, keine */
export async function bookScannedReceiptAction(input: unknown): Promise<BookResult> {
  const { session, tenant } = await requirePermission("stock:write");
  const parsed = receiptSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  const { warehouseId, note, items } = parsed.data;
  try {
    const count = await withTenant(db, tenant.tenantId, async (tx) => {
      if (
        warehouseId &&
        !(await listWarehouses(tx, tenant.tenantId)).some((w) => w.id === warehouseId)
      )
        throw new BatchError("Lager nicht gefunden.");
      let sum = 0;
      for (const item of items) {
        const bestBefore = parseBestBefore(item.bestBefore);
        if (bestBefore === "invalid")
          throw new BatchError("MHD bitte als Datum, z. B. 31.12.2027.");
        const [v] = await tx
          .select({ sku: schema.variants.sku, batchTracked: schema.products.batchTracked })
          .from(schema.variants)
          .innerJoin(schema.products, eq(schema.products.id, schema.variants.productId))
          .where(eq(schema.variants.id, item.variantId));
        if (v?.batchTracked && !item.batchNumber)
          throw new BatchError(`${v.sku}: Bitte die Charge angeben (Chargenpflicht).`);
        await bookStock(tx, tenant.tenantId, {
          variantId: item.variantId,
          quantity: item.quantity,
          reason: "receipt",
          note: note || "Wareneingang per Scanner",
          warehouseId: warehouseId ?? null,
          userId: session.user.id,
          batch: item.batchNumber ? { number: item.batchNumber, bestBefore } : null,
        });
        sum += item.quantity;
      }
      return sum;
    });
    revalidate();
    return { ok: true, text: `${count} Stück in ${items.length} Positionen eingebucht.` };
  } catch (error) {
    return failure(error);
  }
}

const countSchema = z.object({
  warehouseId: z.uuid().nullish(),
  items: z
    .array(z.object({ variantId: z.uuid(), counted: z.number().int().min(0).max(1_000_000) }))
    .min(1, "Noch nichts gezählt.")
    .max(2000, "Höchstens 2000 Artikel auf einmal."),
});

/**
 * Inventur: gezählte Menge je gescanntem Artikel übernehmen – die Differenz zum Bestand im Lager
 * wird als Korrektur „Inventur“ gebucht. Nicht gescannte Artikel bleiben unverändert.
 */
export async function bookInventoryAction(input: unknown): Promise<BookResult> {
  const { session, tenant } = await requirePermission("stock:write");
  const parsed = countSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    const changed = await withTenant(db, tenant.tenantId, async (tx) => {
      const warehouses = await listWarehouses(tx, tenant.tenantId);
      const target = parsed.data.warehouseId ?? (await defaultWarehouseId(tx, tenant.tenantId));
      if (!warehouses.some((w) => w.id === target)) throw new BatchError("Lager nicht gefunden.");
      const ids = parsed.data.items.map((i) => i.variantId);
      const stock = await warehouseStockFor(tx, ids);
      let n = 0;
      for (const item of parsed.data.items) {
        const diff = item.counted - (stock.get(item.variantId)?.get(target) ?? 0);
        if (diff === 0) continue;
        await bookStock(tx, tenant.tenantId, {
          variantId: item.variantId,
          quantity: diff,
          reason: "correction",
          note: "Inventur",
          warehouseId: target,
          userId: session.user.id,
        });
        n += 1;
      }
      return n;
    });
    revalidate();
    return {
      ok: true,
      text:
        changed === 0
          ? "Alles stimmt – keine Korrektur nötig."
          : `${changed} Artikel korrigiert, der Rest stimmte.`,
    };
  } catch (error) {
    return failure(error);
  }
}

function revalidate() {
  revalidatePath("/lager", "layout");
  revalidatePath("/artikel", "layout");
  revalidatePath("/");
}

function failure(error: unknown): BookResult {
  if (error instanceof NegativeStockError)
    return { ok: false, error: "So viel ist nicht auf Lager – der Bestand würde negativ." };
  if (error instanceof SetStockError)
    return { ok: false, error: "Sets haben keinen eigenen Bestand – bitte die Inhalte scannen." };
  if (error instanceof BatchError) return { ok: false, error: error.message };
  throw error;
}
