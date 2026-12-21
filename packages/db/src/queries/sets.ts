import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import type { BoxItem } from "../box-rules.js";
import { variantLabel } from "../catalog-rules.js";
import { products, setComponents, stockLevels, variants } from "../schema/index.js";

/*
 * Sets (Phase J, Verkaufsstückliste): Ein Set ist ein Artikel mit eigenem Preis, aber ohne
 * eigenen Bestand. Lieferbar ist es so oft, wie seine Inhalte reichen; verkauft (und storniert)
 * werden die Inhalte – das läuft über packBox/bookBox wie bei Abo-Boxen. Alle Funktionen
 * erwarten withTenant.
 */

export class SetError extends Error {}

/** Höchstens so viele verschiedene Inhalte je Set */
export const MAX_SET_COMPONENTS = 20;
export const MAX_SET_QUANTITY = 999;

/**
 * Lieferbarer Bestand der Set-Variante `setVariantId` als SQL: wie oft alle Inhalte reichen
 * (Minimum über Bestand ÷ Menge). Ohne Inhalt 0.
 */
export function setStockSql(setVariantId: SQL): SQL<number> {
  return sql<number>`coalesce((
    select min(greatest(coalesce(sl.on_hand, 0), 0) / sc.quantity)
    from ${setComponents} sc
    left join ${stockLevels} sl on sl.variant_id = sc.variant_id
    where sc.set_variant_id = ${setVariantId}), 0)::int`;
}

/** Inhalt eines Sets mit Titeln (Momentaufnahme für Warenkorb, Packzettel und Rechnung) */
export async function setContents(tx: Tx, setVariantId: string): Promise<BoxItem[]> {
  const rows = await tx
    .select({
      variantId: setComponents.variantId,
      quantity: setComponents.quantity,
      title: products.title,
      optionValues: variants.optionValues,
      options: products.options,
    })
    .from(setComponents)
    .innerJoin(variants, eq(variants.id, setComponents.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(setComponents.setVariantId, setVariantId))
    .orderBy(asc(setComponents.position));
  return rows.map((r) => {
    const label = variantLabel(r.optionValues, r.options);
    return {
      variantId: r.variantId,
      quantity: r.quantity,
      title: label ? `${r.title} (${label})` : r.title,
    };
  });
}

export interface SetComponentView extends BoxItem {
  sku: string;
  productId: string;
  stock: number;
}

/** Inhalt mit SKU, Artikel und Bestand – für die Artikelseite im Admin */
export async function setComponentsWithStock(
  tx: Tx,
  setVariantId: string,
): Promise<SetComponentView[]> {
  const rows = await tx
    .select({
      variantId: setComponents.variantId,
      quantity: setComponents.quantity,
      title: products.title,
      optionValues: variants.optionValues,
      options: products.options,
      sku: variants.sku,
      productId: products.id,
      stock: sql<number>`coalesce(${stockLevels.onHand}, 0)`,
    })
    .from(setComponents)
    .innerJoin(variants, eq(variants.id, setComponents.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, setComponents.variantId))
    .where(eq(setComponents.setVariantId, setVariantId))
    .orderBy(asc(setComponents.position));
  return rows.map(({ optionValues, options, ...r }) => {
    const label = variantLabel(optionValues, options);
    return { ...r, title: label ? `${r.title} (${label})` : r.title, stock: Number(r.stock) };
  });
}

/** Ist die Variante die eines Sets? (Sets haben keinen eigenen Bestand) */
export async function isSetVariant(tx: Tx, variantId: string): Promise<boolean> {
  const [row] = await tx
    .select({ isSet: products.isSet })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.id, variantId));
  return row?.isSet ?? false;
}

/** Sets, die eine der Varianten enthalten – „Wanduhr“, „Grillset“ (für Löschen und Hinweise) */
export async function setsContaining(tx: Tx, variantIds: string[]): Promise<string[]> {
  if (variantIds.length === 0) return [];
  const rows = await tx
    .selectDistinct({ title: products.title })
    .from(setComponents)
    .innerJoin(variants, eq(variants.id, setComponents.setVariantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(inArray(setComponents.variantId, variantIds))
    .orderBy(asc(products.title));
  return rows.map((r) => r.title);
}

/** Wirft SetError, wenn eine der Varianten in einem Set steckt (vor dem Löschen) */
export async function assertNotInSet(tx: Tx, variantIds: string[], what: string): Promise<void> {
  const sets = await setsContaining(tx, variantIds);
  if (sets.length === 0) return;
  const names = sets.slice(0, 3).map((t) => `„${t}“`);
  throw new SetError(
    `${what} steckt in ${sets.length === 1 ? "dem Set" : "den Sets"} ${names.join(", ")}${
      sets.length > 3 ? " und weiteren" : ""
    } – erst dort herausnehmen.`,
  );
}

/** Varianten, die in ein Set dürfen: versendete Artikel, keine Sets, keine Boxen */
export async function setCandidates(tx: Tx, exceptProductId: string) {
  const rows = await tx
    .select({
      variantId: variants.id,
      sku: variants.sku,
      title: products.title,
      optionValues: variants.optionValues,
      options: products.options,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      and(
        eq(products.isSet, false),
        sql`${products.box} is null`,
        eq(products.delivery, "ship"),
        sql`${products.id} <> ${exceptProductId}`,
      ),
    )
    .orderBy(asc(products.title), asc(variants.position))
    .limit(500);
  return rows.map(({ optionValues, options, ...r }) => {
    const label = variantLabel(optionValues, options);
    return { ...r, title: label ? `${r.title} (${label})` : r.title };
  });
}

/** Warum der Artikel kein Set sein kann; null = geht */
async function setBlocker(tx: Tx, productId: string): Promise<string | null> {
  const [product] = await tx
    .select({ options: products.options, box: products.box, delivery: products.delivery })
    .from(products)
    .where(eq(products.id, productId));
  if (!product) return "Artikel nicht gefunden.";
  if (product.options.length > 0)
    return "Ein Set hat keine Varianten – erst die Optionen entfernen.";
  if (product.box) return "Eine Abo-Box kann kein Set sein.";
  if (product.delivery === "none")
    return "Ein Set wird versendet – Lieferart „ohne Versand“ geht nicht.";
  return null;
}

/**
 * Artikel zum Set machen (mit Inhalt) oder wieder zum normalen Artikel (`items` = null).
 * Der Inhalt wird ersetzt. Beim Umstellen zum Set muss der eigene Bestand 0 sein – er zählte sonst
 * nirgends mehr. Inhalte: versendete Artikel, keine Sets oder Boxen, jeder nur einmal.
 */
export async function saveSet(
  tx: Tx,
  tenantId: string,
  productId: string,
  items: { variantId: string; quantity: number }[] | null,
): Promise<void> {
  const [variant, more] = await tx
    .select({ id: variants.id, isSet: products.isSet })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.productId, productId))
    .limit(2);
  if (!variant) throw new SetError("Artikel nicht gefunden.");
  if (items === null) {
    await tx.delete(setComponents).where(eq(setComponents.setVariantId, variant.id));
    await tx
      .update(products)
      .set({ isSet: false, updatedAt: new Date() })
      .where(eq(products.id, productId));
    return;
  }
  if (more) throw new SetError("Ein Set hat keine Varianten – erst die Optionen entfernen.");
  const blocker = await setBlocker(tx, productId);
  if (blocker) throw new SetError(blocker);
  if (items.length > MAX_SET_COMPONENTS)
    throw new SetError(`Höchstens ${MAX_SET_COMPONENTS} verschiedene Inhalte.`);
  const ids = items.map((i) => i.variantId);
  if (new Set(ids).size !== ids.length) throw new SetError("Jeden Artikel nur einmal eintragen.");
  if (
    items.some(
      (i) => !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > MAX_SET_QUANTITY,
    )
  )
    throw new SetError(`Menge 1 bis ${MAX_SET_QUANTITY}.`);
  if (ids.length > 0) {
    const valid = await tx
      .select({ id: variants.id })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(
        and(
          inArray(variants.id, ids),
          eq(products.isSet, false),
          sql`${products.box} is null`,
          eq(products.delivery, "ship"),
          sql`${products.id} <> ${productId}`,
        ),
      );
    if (valid.length !== ids.length)
      throw new SetError(
        "In ein Set gehören nur versendete Artikel – keine Sets, Boxen oder es selbst.",
      );
  }
  if (!variant.isSet) {
    // Steckt der Artikel selbst in einem Set, ginge es im Kreis
    await assertNotInSet(tx, [variant.id], "Der Artikel");
    const [level] = await tx
      .select({ onHand: stockLevels.onHand })
      .from(stockLevels)
      .where(eq(stockLevels.variantId, variant.id));
    if ((level?.onHand ?? 0) !== 0)
      throw new SetError(
        `Der Artikel hat noch ${level!.onHand} Stück eigenen Bestand – erst unter Lager auf 0 buchen.`,
      );
  }
  await tx.delete(setComponents).where(eq(setComponents.setVariantId, variant.id));
  if (items.length > 0)
    await tx.insert(setComponents).values(
      items.map((i, position) => ({
        tenantId,
        setVariantId: variant.id,
        variantId: i.variantId,
        quantity: i.quantity,
        position,
      })),
    );
  await tx
    .update(products)
    .set({ isSet: true, updatedAt: new Date() })
    .where(eq(products.id, productId));
}

/**
 * Set aus einem Umzug: Inhalte per SKU. Fehlt ein Inhalt, bleibt das Set leer (nicht bestellbar)
 * statt mit falschem Inhalt – die fehlenden SKUs kommen zurück.
 */
export async function saveSetBySkus(
  tx: Tx,
  tenantId: string,
  productId: string,
  items: { sku: string; quantity: number }[],
): Promise<{ missing: string[] }> {
  const skus = [...new Set(items.map((i) => i.sku))];
  const found = skus.length
    ? await tx
        .select({ id: variants.id, sku: variants.sku })
        .from(variants)
        .where(inArray(variants.sku, skus))
    : [];
  const bySku = new Map(found.map((f) => [f.sku, f.id] as const));
  const missing = skus.filter((s) => !bySku.has(s));
  // Gleiche SKU mehrfach (Quelle listet sie doppelt): Mengen zusammenzählen
  const merged = new Map<string, number>();
  for (const i of items) merged.set(i.sku, (merged.get(i.sku) ?? 0) + i.quantity);
  await saveSet(
    tx,
    tenantId,
    productId,
    missing.length
      ? []
      : [...merged].map(([sku, quantity]) => ({ variantId: bySku.get(sku)!, quantity })),
  );
  return { missing };
}

/**
 * Bestand je Variante wie im Shop: bei Sets so oft, wie die Inhalte reichen, sonst der eigene.
 * Für Artikelseite, REST-API und Claude.
 */
export async function availableStock(tx: Tx, variantIds: string[]): Promise<Map<string, number>> {
  const result = new Map(variantIds.map((id) => [id, 0]));
  if (variantIds.length === 0) return result;
  const rows = await tx
    .select({
      id: variants.id,
      stock: sql<number>`case when ${products.isSet} then ${setStockSql(sql`${variants.id}`)}
        else coalesce(${stockLevels.onHand}, 0) end`,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(inArray(variants.id, variantIds));
  for (const row of rows) result.set(row.id, Number(row.stock));
  return result;
}
