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

/** Ist die Variante die eines Sets? (Sets haben keinen eigenen Bestand; vorproduzierte schon) */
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
    .select({ box: products.box, delivery: products.delivery })
    .from(products)
    .where(eq(products.id, productId));
  if (!product) return "Artikel nicht gefunden.";
  if (product.box) return "Eine Abo-Box kann kein Set sein.";
  if (product.delivery === "none")
    return "Ein Set wird versendet – Lieferart „ohne Versand“ geht nicht.";
  return null;
}

export interface SetItem {
  variantId: string;
  quantity: number;
}

/** Inhalt je Set-Variante (Set-Variante → Inhalt); ohne Eintrag bleibt eine Variante leer */
export type SetContents = Record<string, SetItem[]>;

/**
 * Artikel zum Set machen (mit Inhalt) oder wieder zum normalen Artikel (`contents` = null).
 * Seit Sprint J3 hat jede Set-Variante ihren eigenen Inhalt: `contents` je Variante; eine Liste
 * gilt für einen Artikel ohne Varianten. Der Inhalt wird ersetzt; Varianten ohne Inhalt sind
 * nicht bestellbar. Beim Umstellen zum Set muss der eigene Bestand aller Varianten 0 sein – er
 * zählte sonst nirgends mehr. Inhalte: versendete Artikel, keine Sets oder Boxen, nicht der
 * Artikel selbst, je Variante jeder nur einmal.
 *
 * `assembled` (Fertigung): vorproduziert – der Inhalt ist das Rezept, der Artikel behält seinen
 * eigenen Bestand und gilt nicht als Set (`is_set` false). Von vorproduziert zurück zum Set geht
 * nur mit Bestand 0 („erst zerlegen“).
 */
export async function saveSet(
  tx: Tx,
  tenantId: string,
  productId: string,
  contents: SetItem[] | SetContents | null,
  options: { assembled?: boolean } = {},
): Promise<void> {
  const assembled = options.assembled ?? false;
  const own = await tx
    .select({
      id: variants.id,
      isSet: products.isSet,
      assembled: products.assembled,
      sku: variants.sku,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.productId, productId))
    .orderBy(asc(variants.position));
  if (own.length === 0) throw new SetError("Artikel nicht gefunden.");
  const ownIds = own.map((v) => v.id);
  if (contents === null) {
    await tx.delete(setComponents).where(inArray(setComponents.setVariantId, ownIds));
    await tx
      .update(products)
      .set({ isSet: false, assembled: false, updatedAt: new Date() })
      .where(eq(products.id, productId));
    return;
  }
  let byVariant: SetContents;
  if (Array.isArray(contents)) {
    if (own.length > 1) throw new SetError("Bitte den Inhalt je Variante angeben.");
    byVariant = { [own[0]!.id]: contents };
  } else {
    byVariant = contents;
    if (Object.keys(byVariant).some((id) => !ownIds.includes(id)))
      throw new SetError("Variante nicht gefunden.");
  }
  const blocker = await setBlocker(tx, productId);
  if (blocker) throw new SetError(blocker);
  const all: string[] = [];
  for (const items of Object.values(byVariant)) {
    if (items.length > MAX_SET_COMPONENTS)
      throw new SetError(`Höchstens ${MAX_SET_COMPONENTS} verschiedene Inhalte je Variante.`);
    const ids = items.map((i) => i.variantId);
    if (new Set(ids).size !== ids.length)
      throw new SetError("Jeden Artikel je Variante nur einmal eintragen.");
    if (
      items.some(
        (i) => !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > MAX_SET_QUANTITY,
      )
    )
      throw new SetError(`Menge 1 bis ${MAX_SET_QUANTITY}.`);
    all.push(...ids);
  }
  const distinct = [...new Set(all)];
  if (distinct.length > 0) {
    const valid = await tx
      .select({ id: variants.id })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(
        and(
          inArray(variants.id, distinct),
          eq(products.isSet, false),
          sql`${products.box} is null`,
          eq(products.delivery, "ship"),
          sql`${products.id} <> ${productId}`,
        ),
      );
    if (valid.length !== distinct.length)
      throw new SetError(
        "In ein Set gehören nur versendete Artikel – keine Sets, Boxen oder es selbst.",
      );
  }
  // Vorproduziert hat eigenen Bestand und darf selbst in Sets stecken; zum Set (ohne eigenen
  // Bestand) wird nur, wer es noch nicht ist
  if (!assembled && !own[0]!.isSet) {
    // Steckt der Artikel selbst in einem Set, ginge es im Kreis
    await assertNotInSet(tx, ownIds, "Der Artikel");
    const levels = await tx
      .select({ variantId: stockLevels.variantId, onHand: stockLevels.onHand })
      .from(stockLevels)
      .where(inArray(stockLevels.variantId, ownIds));
    const stocked = levels.find((l) => l.onHand !== 0);
    if (stocked) {
      const sku = own.find((v) => v.id === stocked.variantId)?.sku;
      throw new SetError(
        `${own.length > 1 && sku ? `Die Variante ${sku}` : "Der Artikel"} hat noch ${stocked.onHand} Stück eigenen Bestand – erst ${own[0]!.assembled ? "zerlegen oder " : ""}unter Lager auf 0 buchen.`,
      );
    }
  }
  await tx.delete(setComponents).where(inArray(setComponents.setVariantId, ownIds));
  const rows = Object.entries(byVariant).flatMap(([setVariantId, items]) =>
    items.map((i, position) => ({
      tenantId,
      setVariantId,
      variantId: i.variantId,
      quantity: i.quantity,
      position,
    })),
  );
  if (rows.length > 0) await tx.insert(setComponents).values(rows);
  await tx
    .update(products)
    .set({ isSet: !assembled, assembled, updatedAt: new Date() })
    .where(eq(products.id, productId));
}

/** Inhalt aller Varianten eines Sets mit Bestand – für die Artikelseite im Admin (J3) */
export async function setComponentsByVariant(
  tx: Tx,
  setVariantIds: string[],
): Promise<Map<string, SetComponentView[]>> {
  const result = new Map<string, SetComponentView[]>(setVariantIds.map((id) => [id, []]));
  for (const id of setVariantIds) result.set(id, await setComponentsWithStock(tx, id));
  return result;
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
