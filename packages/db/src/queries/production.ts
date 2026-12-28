import { and, asc, desc, eq, inArray, like, ne, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { berlinToday, formatBestBefore } from "../batch-rules.js";
import { variantLabel } from "../catalog-rules.js";
import {
  productions,
  products,
  setComponents,
  stockBatches,
  stockMovements,
  user,
  variants,
  warehouses,
  warehouseStock,
} from "../schema/index.js";
import {
  BatchError,
  batchFor,
  bookStock,
  defaultWarehouseId,
  NegativeStockError,
} from "./stock.js";

/*
 * Fertigung (vorproduzierte Sets): Ein Artikel mit `assembled` hat eigenen Bestand; sein Set-Inhalt
 * ist das Rezept. „Fertigen“ bucht im Lager die Inhalte ab (nach MHD, nur verkäufliche Chargen)
 * und die Fertigware ein – bei Chargenpflicht in eine Charge, deren MHD höchstens das früheste der
 * Inhalte sein sollte. „Zerlegen“ nimmt Stück einer Fertigung zurück: Fertigware ab, Inhalte in
 * die Chargen zurück, aus denen sie kamen. Alles steht im Lagerjournal (Grund „Fertigung“).
 * Alle Funktionen erwarten withTenant.
 */

export class ProductionError extends Error {}

/** Höchstens so viele Stück je Fertigung */
export const MAX_PRODUCTION = 10_000;

export interface RecipeLine {
  variantId: string;
  title: string;
  sku: string;
  /** Menge je Stück Fertigware */
  quantity: number;
  /** Verkäuflicher Bestand im Lager (ohne abgelaufene, gesperrte und Angebots-Chargen) */
  available: number;
  /** Frühestes MHD der verkäuflichen Chargen im Lager – die nimmt die Fertigung zuerst */
  earliestBestBefore: string | null;
}

export interface ProductionPreview {
  warehouseId: string;
  batchTracked: boolean;
  recipe: RecipeLine[];
  /** So viele Stück reichen die Inhalte im Lager */
  possible: number;
  /** Frühestes MHD der Inhalte – Vorschlag für das MHD der Fertigware */
  earliestBestBefore: string | null;
  /** Vorschlag für die Chargennummer: F + Datum, bei Bedarf mit Zähler */
  suggestedBatch: string;
}

async function assembledVariant(tx: Tx, variantId: string) {
  const [row] = await tx
    .select({
      title: products.title,
      options: products.options,
      optionValues: variants.optionValues,
      assembled: products.assembled,
      batchTracked: products.batchTracked,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.id, variantId));
  if (!row) throw new ProductionError("Artikel nicht gefunden.");
  if (!row.assembled)
    throw new ProductionError(
      "Gefertigt werden nur vorproduzierte Artikel – am Artikel unter „Set“ einstellen.",
    );
  const label = variantLabel(row.optionValues, row.options);
  return { ...row, name: label ? `${row.title} (${label})` : row.title };
}

async function warehouseOrDefault(tx: Tx, tenantId: string, warehouseId?: string | null) {
  if (!warehouseId) return defaultWarehouseId(tx, tenantId);
  const [row] = await tx
    .select({ id: warehouses.id })
    .from(warehouses)
    .where(eq(warehouses.id, warehouseId));
  if (!row) throw new ProductionError("Lager nicht gefunden.");
  return row.id;
}

/** Rezept der Variante mit verkäuflichem Bestand und frühestem MHD je Inhalt im Lager */
async function recipeIn(tx: Tx, variantId: string, warehouseId: string): Promise<RecipeLine[]> {
  const rows = await tx
    .select({
      variantId: setComponents.variantId,
      quantity: setComponents.quantity,
      title: products.title,
      options: products.options,
      optionValues: variants.optionValues,
      sku: variants.sku,
      // Lagerbestand minus Chargen, die nicht zählen (abgelaufen, gesperrt, im Angebot)
      available: sql<number>`greatest(coalesce((select ws.on_hand from ${warehouseStock} ws
        where ws.variant_id = ${setComponents.variantId} and ws.warehouse_id = ${warehouseId}), 0)
        - coalesce((select sum(b.on_hand) from ${stockBatches} b
        where b.variant_id = ${setComponents.variantId} and b.warehouse_id = ${warehouseId}
        and not b.counted), 0), 0)::int`,
      earliest: sql<string | null>`(select min(b.best_before)::text from ${stockBatches} b
        where b.variant_id = ${setComponents.variantId} and b.warehouse_id = ${warehouseId}
        and b.counted and b.on_hand > 0)`,
    })
    .from(setComponents)
    .innerJoin(variants, eq(variants.id, setComponents.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(setComponents.setVariantId, variantId))
    .orderBy(asc(setComponents.position));
  return rows.map((r) => {
    const label = variantLabel(r.optionValues, r.options);
    return {
      variantId: r.variantId,
      title: label ? `${r.title} (${label})` : r.title,
      sku: r.sku,
      quantity: r.quantity,
      available: Number(r.available),
      earliestBestBefore: r.earliest,
    };
  });
}

/** Chargennummer F + JJMMTT; gibt es sie im Lager schon, mit -2, -3 … */
async function suggestBatch(tx: Tx, variantId: string, warehouseId: string): Promise<string> {
  const base = `F${berlinToday().slice(2).replaceAll("-", "")}`;
  const taken = new Set(
    (
      await tx
        .select({ number: stockBatches.number })
        .from(stockBatches)
        .where(
          and(
            eq(stockBatches.variantId, variantId),
            eq(stockBatches.warehouseId, warehouseId),
            like(stockBatches.number, `${base}%`),
          ),
        )
    ).map((r) => r.number.toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`.toLowerCase())) return `${base}-${i}`;
}

/** Was im Lager für eine Fertigung bereitliegt (für das Formular) */
export async function productionPreview(
  tx: Tx,
  tenantId: string,
  variantId: string,
  warehouseId?: string | null,
): Promise<ProductionPreview> {
  const variant = await assembledVariant(tx, variantId);
  const warehouse = await warehouseOrDefault(tx, tenantId, warehouseId);
  const recipe = await recipeIn(tx, variantId, warehouse);
  const dates = recipe.map((r) => r.earliestBestBefore).filter((d): d is string => Boolean(d));
  return {
    warehouseId: warehouse,
    batchTracked: variant.batchTracked,
    recipe,
    possible:
      recipe.length === 0
        ? 0
        : Math.min(...recipe.map((r) => Math.floor(r.available / r.quantity))),
    earliestBestBefore: dates.length ? dates.sort()[0]! : null,
    suggestedBatch: await suggestBatch(tx, variantId, warehouse),
  };
}

export interface ProduceInput {
  variantId: string;
  quantity: number;
  /** Ohne Angabe das Standard-Lager */
  warehouseId?: string | null;
  /** Charge der Fertigware – Pflicht bei Chargenpflicht, sonst ignoriert */
  batch?: { number: string; bestBefore: string | null } | null;
  note?: string;
  userId?: string | null;
}

export interface ProduceResult {
  productionId: string;
  /** Frühestes MHD der verbrauchten Inhalte */
  earliestBestBefore: string | null;
  /** MHD der Fertigware liegt nach dem frühesten der Inhalte */
  laterThanContents: boolean;
}

function checkQuantity(quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_PRODUCTION)
    throw new ProductionError(`Menge 1 bis ${MAX_PRODUCTION.toLocaleString("de-DE")}.`);
}

/**
 * Fertigen: `quantity` Stück aus dem Rezept im Lager. Reicht ein Inhalt nicht, wirft
 * ProductionError und nichts ist gebucht (der Aufrufer bricht die Transaktion ab).
 */
export async function produce(
  tx: Tx,
  tenantId: string,
  input: ProduceInput,
): Promise<ProduceResult> {
  checkQuantity(input.quantity);
  const variant = await assembledVariant(tx, input.variantId);
  const warehouseId = await warehouseOrDefault(tx, tenantId, input.warehouseId);
  const recipe = await recipeIn(tx, input.variantId, warehouseId);
  if (recipe.length === 0)
    throw new ProductionError("Diese Variante hat noch kein Rezept – Inhalt am Artikel eintragen.");
  let batchId: string | null = null;
  if (variant.batchTracked) {
    if (!input.batch?.number.trim() || !input.batch.bestBefore)
      throw new ProductionError("Chargenpflicht: Bitte Charge und MHD der Fertigware angeben.");
    try {
      batchId = await batchFor(tx, tenantId, input.variantId, warehouseId, input.batch);
    } catch (error) {
      if (error instanceof BatchError) throw new ProductionError(error.message);
      throw error;
    }
  }
  const note = input.note?.trim() ?? "";
  const [production] = await tx
    .insert(productions)
    .values({
      tenantId,
      variantId: input.variantId,
      warehouseId,
      kind: "assemble",
      quantity: input.quantity,
      batchId,
      note,
      createdBy: input.userId ?? null,
    })
    .returning({ id: productions.id });
  const productionId = production!.id;
  for (const line of recipe) {
    const need = line.quantity * input.quantity;
    try {
      await bookStock(tx, tenantId, {
        variantId: line.variantId,
        quantity: -need,
        reason: "production",
        warehouseId,
        note: [`Für „${variant.name}“`, note].filter(Boolean).join(" · "),
        userId: input.userId,
        productionId,
      });
    } catch (error) {
      if (error instanceof NegativeStockError)
        throw new ProductionError(
          `Zu wenig „${line.title}“: gebraucht ${need}, verkäuflich im Lager ${line.available}.`,
        );
      throw error;
    }
  }
  await bookStock(tx, tenantId, {
    variantId: input.variantId,
    quantity: input.quantity,
    reason: "production",
    warehouseId,
    batchId,
    note: ["Gefertigt", note].filter(Boolean).join(" · "),
    userId: input.userId,
    productionId,
  });
  const [used] = await tx
    .select({ earliest: sql<string | null>`min(${stockBatches.bestBefore})::text` })
    .from(stockMovements)
    .innerJoin(stockBatches, eq(stockBatches.id, stockMovements.batchId))
    .where(
      and(
        eq(stockMovements.productionId, productionId),
        ne(stockMovements.variantId, input.variantId),
      ),
    );
  const earliest = used?.earliest ?? null;
  const own = input.batch?.bestBefore ?? null;
  return {
    productionId,
    earliestBestBefore: earliest,
    laterThanContents: Boolean(variant.batchTracked && earliest && own && own > earliest),
  };
}

/** Wie viele Stück einer Fertigung noch zerlegt werden können */
async function remainingOf(tx: Tx, productionId: string, produced: number): Promise<number> {
  const [row] = await tx
    .select({ done: sql<number>`coalesce(sum(${productions.quantity}), 0)::int` })
    .from(productions)
    .where(eq(productions.sourceId, productionId));
  return produced - Number(row?.done ?? 0);
}

/**
 * Zerlegen: `quantity` Stück der Fertigung `productionId` zurück in ihre Inhalte. Die Fertigware
 * kommt aus der Charge der Fertigung (ohne Charge nach MHD), die Inhalte gehen in die Chargen
 * zurück, aus denen die Fertigung sie genommen hat.
 */
export async function disassemble(
  tx: Tx,
  tenantId: string,
  input: { productionId: string; quantity: number; note?: string; userId?: string | null },
): Promise<{ productionId: string }> {
  checkQuantity(input.quantity);
  const [source] = await tx
    .select()
    .from(productions)
    .where(eq(productions.id, input.productionId));
  if (!source || source.kind !== "assemble") throw new ProductionError("Fertigung nicht gefunden.");
  const variant = await tx
    .select({ title: products.title })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.id, source.variantId));
  const remaining = await remainingOf(tx, source.id, source.quantity);
  if (input.quantity > remaining)
    throw new ProductionError(
      remaining === 0
        ? "Diese Fertigung ist schon ganz zerlegt."
        : `Von dieser Fertigung lassen sich höchstens ${remaining} Stück zerlegen.`,
    );
  const note = input.note?.trim() ?? "";
  const [production] = await tx
    .insert(productions)
    .values({
      tenantId,
      variantId: source.variantId,
      warehouseId: source.warehouseId,
      kind: "disassemble",
      quantity: input.quantity,
      sourceId: source.id,
      batchId: source.batchId,
      note,
      createdBy: input.userId ?? null,
    })
    .returning({ id: productions.id });
  const productionId = production!.id;
  try {
    await bookStock(tx, tenantId, {
      variantId: source.variantId,
      quantity: -input.quantity,
      reason: "production",
      warehouseId: source.warehouseId,
      batchId: source.batchId,
      note: ["Zerlegt", note].filter(Boolean).join(" · "),
      userId: input.userId,
      productionId,
    });
  } catch (error) {
    if (error instanceof NegativeStockError)
      throw new ProductionError(
        source.batchId
          ? "In der Charge dieser Fertigung liegen nicht mehr genug Stück."
          : "Im Lager liegen nicht mehr genug Stück der Fertigware.",
      );
    throw error;
  }
  // Je Inhalt und Charge: verbraucht minus schon zurückgebucht (frühere Zerlegungen)
  const consumed = await tx
    .select({
      variantId: stockMovements.variantId,
      batchId: stockMovements.batchId,
      out: sql<number>`(-sum(${stockMovements.quantity}))::int`,
    })
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.productionId, source.id),
        ne(stockMovements.variantId, source.variantId),
      ),
    )
    .groupBy(stockMovements.variantId, stockMovements.batchId)
    // Wie beim Abbuchen: Chargen nach MHD (früheste zuerst), der Bestand ohne Charge zuletzt
    .orderBy(
      sql`(select b.best_before from ${stockBatches} b where b.id = ${stockMovements.batchId}) asc nulls last`,
      sql`(select b.created_at from ${stockBatches} b where b.id = ${stockMovements.batchId}) asc nulls last`,
    );
  const earlier = (
    await tx
      .select({ id: productions.id })
      .from(productions)
      .where(eq(productions.sourceId, source.id))
  )
    .map((p) => p.id)
    .filter((id) => id !== productionId);
  const back = earlier.length
    ? await tx
        .select({
          variantId: stockMovements.variantId,
          batchId: stockMovements.batchId,
          in: sql<number>`sum(${stockMovements.quantity})::int`,
        })
        .from(stockMovements)
        .where(
          and(
            inArray(stockMovements.productionId, earlier),
            ne(stockMovements.variantId, source.variantId),
          ),
        )
        .groupBy(stockMovements.variantId, stockMovements.batchId)
    : [];
  const key = (variantId: string, batchId: string | null) => `${variantId}:${batchId ?? ""}`;
  const returned = new Map(back.map((r) => [key(r.variantId, r.batchId), Number(r.in)]));
  const totals = new Map<string, number>();
  for (const row of consumed)
    totals.set(row.variantId, (totals.get(row.variantId) ?? 0) + Number(row.out));
  for (const [componentId, total] of totals) {
    // Menge je Stück aus der Fertigung selbst – ein später geändertes Rezept zählt nicht
    let open = (total / source.quantity) * input.quantity;
    for (const row of consumed.filter((r) => r.variantId === componentId)) {
      if (open <= 0) break;
      const left = Number(row.out) - (returned.get(key(row.variantId, row.batchId)) ?? 0);
      const quantity = Math.min(open, left);
      if (quantity <= 0) continue;
      await bookStock(tx, tenantId, {
        variantId: componentId,
        quantity,
        reason: "production",
        warehouseId: source.warehouseId,
        batchId: row.batchId,
        note: [`Aus „${variant[0]?.title ?? ""}“ zerlegt`, note].filter(Boolean).join(" · "),
        userId: input.userId,
        productionId,
      });
      open -= quantity;
    }
  }
  return { productionId };
}

export interface ProductionRow {
  id: string;
  kind: "assemble" | "disassemble";
  quantity: number;
  /** Bei einer Fertigung: so viele Stück lassen sich noch zerlegen */
  remaining: number;
  warehouseName: string;
  batchNumber: string | null;
  bestBefore: string | null;
  note: string;
  createdAt: Date;
  createdByName: string | null;
}

/** Letzte Fertigungen und Zerlegungen der Variante, neueste zuerst */
export async function listProductions(
  tx: Tx,
  variantId: string,
  limit = 20,
): Promise<ProductionRow[]> {
  const rows = await tx
    .select({
      id: productions.id,
      kind: productions.kind,
      quantity: productions.quantity,
      done: sql<number>`coalesce((select sum(c.quantity) from ${productions} c
        where c.source_id = ${productions.id}), 0)::int`,
      warehouseName: warehouses.name,
      batchNumber: stockBatches.number,
      bestBefore: stockBatches.bestBefore,
      note: productions.note,
      createdAt: productions.createdAt,
      createdByName: user.name,
    })
    .from(productions)
    .innerJoin(warehouses, eq(warehouses.id, productions.warehouseId))
    .leftJoin(stockBatches, eq(stockBatches.id, productions.batchId))
    .leftJoin(user, eq(user.id, productions.createdBy))
    .where(eq(productions.variantId, variantId))
    .orderBy(desc(productions.createdAt))
    .limit(limit);
  return rows.map(({ done, ...r }) => ({
    ...r,
    remaining: r.kind === "assemble" ? r.quantity - Number(done) : 0,
  }));
}

/** „MHD 12.03.2027“ der Fertigware liegt nach dem frühesten MHD der Inhalte – Hinweistext */
export function laterBestBeforeNotice(earliest: string): string {
  return `Hinweis: Ein Inhalt ist nur bis ${formatBestBefore(earliest)} haltbar – das MHD der Fertigware liegt später.`;
}
