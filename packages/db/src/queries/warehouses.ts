import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { stockMovements, warehouses, warehouseStock } from "../schema/index.js";
import { defaultWarehouseId } from "./stock.js";

/* Lager verwalten (Len, 02.11.). Alle Funktionen erwarten withTenant. */

export type Warehouse = typeof warehouses.$inferSelect;

export interface WarehouseInput {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  sellable: boolean;
}

export class WarehouseError extends Error {}

export const WAREHOUSE_NAME_MAX = 60;

/** Alle Lager, Standard zuerst; legt das Hauptlager an, falls es noch keins gibt */
export async function listWarehouses(tx: Tx, tenantId: string): Promise<Warehouse[]> {
  await defaultWarehouseId(tx, tenantId);
  return tx
    .select()
    .from(warehouses)
    .orderBy(desc(warehouses.isDefault), asc(warehouses.position), asc(warehouses.name));
}

export interface WarehouseSummary {
  /** Varianten mit Bestand in diesem Lager */
  variants: number;
  /** Stück insgesamt */
  units: number;
  /** Gibt es Buchungen? Dann lässt es sich nicht löschen */
  booked: boolean;
}

export async function warehouseSummaries(tx: Tx): Promise<Map<string, WarehouseSummary>> {
  const stock = await tx
    .select({
      id: warehouseStock.warehouseId,
      variants: sql<number>`count(*) filter (where ${warehouseStock.onHand} > 0)::int`,
      units: sql<number>`coalesce(sum(${warehouseStock.onHand}), 0)::int`,
    })
    .from(warehouseStock)
    .groupBy(warehouseStock.warehouseId);
  const booked = await tx.selectDistinct({ id: stockMovements.warehouseId }).from(stockMovements);
  const result = new Map<string, WarehouseSummary>();
  for (const b of booked) result.set(b.id, { variants: 0, units: 0, booked: true });
  for (const s of stock)
    result.set(s.id, { variants: s.variants, units: s.units, booked: result.has(s.id) });
  return result;
}

function clean(input: WarehouseInput): WarehouseInput {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) throw new WarehouseError("Bitte einen Namen angeben.");
  if (name.length > WAREHOUSE_NAME_MAX)
    throw new WarehouseError(`Name: höchstens ${WAREHOUSE_NAME_MAX} Zeichen.`);
  return {
    name,
    street: input.street.trim().slice(0, 120),
    postalCode: input.postalCode.trim().slice(0, 12),
    city: input.city.trim().slice(0, 80),
    country: input.country.trim().toUpperCase().slice(0, 2) || "DE",
    sellable: input.sellable,
  };
}

async function nameTaken(tx: Tx, name: string, exceptId?: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: warehouses.id })
    .from(warehouses)
    .where(
      and(
        sql`lower(${warehouses.name}) = lower(${name})`,
        exceptId ? ne(warehouses.id, exceptId) : undefined,
      ),
    );
  return !!row;
}

/** Neues Lager oder Änderung (mit `id`). Der Name ist je Firma eindeutig. */
export async function saveWarehouse(
  tx: Tx,
  tenantId: string,
  raw: WarehouseInput,
  id?: string,
): Promise<string> {
  const input = clean(raw);
  if (await nameTaken(tx, input.name, id))
    throw new WarehouseError(`Ein Lager „${input.name}“ gibt es schon.`);
  if (id) {
    const [row] = await tx
      .update(warehouses)
      .set({ ...input, updatedAt: sql`now()` })
      .where(eq(warehouses.id, id))
      .returning({ id: warehouses.id });
    if (!row) throw new WarehouseError("Lager nicht gefunden.");
    return row.id;
  }
  await defaultWarehouseId(tx, tenantId);
  const [{ next }] = (await tx
    .select({ next: sql<number>`coalesce(max(${warehouses.position}), 0)::int + 1` })
    .from(warehouses)) as [{ next: number }];
  const [row] = await tx
    .insert(warehouses)
    .values({ tenantId, ...input, position: next })
    .returning({ id: warehouses.id });
  return row!.id;
}

/** Zum Standard-Lager machen: Verkäufe buchen zuerst hier ab, Eingänge ohne Angabe landen hier */
export async function setDefaultWarehouse(tx: Tx, id: string): Promise<void> {
  const [target] = await tx.select().from(warehouses).where(eq(warehouses.id, id));
  if (!target) throw new WarehouseError("Lager nicht gefunden.");
  await tx.update(warehouses).set({ isDefault: false }).where(eq(warehouses.isDefault, true));
  await tx.update(warehouses).set({ isDefault: true }).where(eq(warehouses.id, id));
}

/**
 * Lager löschen – nur ohne Buchungen (das Journal bleibt vollständig) und nicht das Standard-Lager.
 * Mit Buchungen: Bestand umbuchen und „Für den Shop“ ausschalten.
 */
export async function deleteWarehouse(tx: Tx, id: string): Promise<void> {
  const [target] = await tx.select().from(warehouses).where(eq(warehouses.id, id));
  if (!target) throw new WarehouseError("Lager nicht gefunden.");
  if (target.isDefault)
    throw new WarehouseError(
      "Das Standard-Lager lässt sich nicht löschen – erst ein anderes zum Standard machen.",
    );
  const [booked] = await tx
    .select({ id: stockMovements.id })
    .from(stockMovements)
    .where(eq(stockMovements.warehouseId, id))
    .limit(1);
  if (booked)
    throw new WarehouseError(
      "In diesem Lager wurde schon gebucht – das Journal muss erhalten bleiben. Bestand umbuchen und „Für den Shop“ ausschalten.",
    );
  await tx.delete(warehouses).where(eq(warehouses.id, id));
}

/** Lager anhand von ID oder Name finden (API, Claude) */
export async function findWarehouse(tx: Tx, idOrName: string): Promise<Warehouse | null> {
  const isUuid = /^[0-9a-f-]{36}$/i.test(idOrName);
  const [row] = await tx
    .select()
    .from(warehouses)
    .where(
      isUuid
        ? eq(warehouses.id, idOrName)
        : sql`lower(${warehouses.name}) = lower(${idOrName.trim()})`,
    );
  return row ?? null;
}
