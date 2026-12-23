import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  boxConfigIssue,
  boxMonth,
  boxStock,
  describeMonth,
  pickIssue,
  type BoxConfig,
  type BoxItem,
} from "../box-rules.js";
import { UNLIMITED_STOCK, variantLabel, type ProductDelivery } from "../catalog-rules.js";
import { boxContents, products, variants } from "../schema/index.js";
import { setContents } from "./sets.js";
import { bookStock, stockForVariants } from "./stock.js";

/* Abo-Boxen (Sprint S7 Schritt 3). Alle Funktionen erwarten withTenant. */

export class BoxError extends Error {}

/** Box-Einstellung des Artikels zur Variante; null = keine Box */
export async function boxOfVariant(tx: Tx, variantId: string): Promise<BoxConfig | null> {
  const [row] = await tx
    .select({ box: products.box })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.id, variantId));
  return row?.box ?? null;
}

export interface BoxOption {
  variantId: string;
  title: string;
  price: number;
  stock: number;
}

/** Wählbare Inhalte einer Box zum Selbstzusammenstellen: aktive Artikel der Kategorie, keine Boxen oder Sets */
export async function boxOptions(tx: Tx, categoryId: string): Promise<BoxOption[]> {
  const rows = await tx
    .select({ variant: variants, title: products.title, options: products.options })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      and(
        eq(products.categoryId, categoryId),
        eq(products.active, true),
        isNull(products.box),
        eq(products.isSet, false),
        eq(products.delivery, "ship"),
      ),
    )
    .orderBy(asc(products.title), asc(variants.position))
    .limit(100);
  const stock = await stockForVariants(
    tx,
    rows.map((r) => r.variant.id),
  );
  return rows.map(({ variant, title, options }) => {
    const label = variantLabel(variant.optionValues, options);
    return {
      variantId: variant.id,
      title: label ? `${title} (${label})` : title,
      price: variant.priceGross,
      stock: stock.get(variant.id) ?? 0,
    };
  });
}

/** Auswahl des Kunden prüfen und mit Titeln versehen; BoxError mit deutscher Meldung */
export async function resolveSelection(
  tx: Tx,
  config: BoxConfig,
  picks: { variantId: string; quantity: number }[],
): Promise<BoxItem[]> {
  if (config.kind !== "pick") throw new BoxError("Diese Box stellt der Shop zusammen.");
  // Gleiche Variante zusammenfassen
  const merged = new Map<string, number>();
  for (const p of picks) merged.set(p.variantId, (merged.get(p.variantId) ?? 0) + p.quantity);
  const list = [...merged].map(([variantId, quantity]) => ({ variantId, quantity }));
  const issue = pickIssue(config, list);
  if (issue) throw new BoxError(issue);
  const options = new Map(
    (await boxOptions(tx, config.categoryId)).map((o) => [o.variantId, o] as const),
  );
  return list.map((p) => {
    const option = options.get(p.variantId);
    if (!option) throw new BoxError("Ein gewählter Artikel gehört nicht (mehr) zur Box.");
    return { ...p, title: option.title };
  });
}

/** Geplanter Inhalt einer kuratierten Box im Monat (leer = noch nicht geplant) */
export async function curatedContents(
  tx: Tx,
  productId: string,
  month: string,
): Promise<BoxItem[]> {
  const rows = await tx
    .select({
      variantId: boxContents.variantId,
      quantity: boxContents.quantity,
      title: products.title,
      optionValues: variants.optionValues,
      options: products.options,
    })
    .from(boxContents)
    .innerJoin(variants, eq(variants.id, boxContents.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(and(eq(boxContents.productId, productId), eq(boxContents.month, month)))
    .orderBy(asc(boxContents.position));
  return rows.map((r) => {
    const label = variantLabel(r.optionValues, r.options);
    return {
      variantId: r.variantId,
      quantity: r.quantity,
      title: label ? `${r.title} (${label})` : r.title,
    };
  });
}

/** Alle geplanten Monate einer kuratierten Box, neueste zuletzt */
export async function listBoxPlan(
  tx: Tx,
  productId: string,
): Promise<{ month: string; items: BoxItem[] }[]> {
  const months = await tx
    .selectDistinct({ month: boxContents.month })
    .from(boxContents)
    .where(eq(boxContents.productId, productId))
    .orderBy(asc(boxContents.month));
  const result = [];
  for (const { month } of months)
    result.push({ month, items: await curatedContents(tx, productId, month) });
  return result;
}

/** Inhalt eines Monats festlegen (ersetzt den bisherigen); leer = Monat entfernen */
export async function saveBoxMonth(
  tx: Tx,
  tenantId: string,
  productId: string,
  month: string,
  items: { variantId: string; quantity: number }[],
): Promise<void> {
  const [product] = await tx
    .select({ box: products.box })
    .from(products)
    .where(eq(products.id, productId));
  if (product?.box?.kind !== "curated") throw new BoxError("Der Artikel ist keine kuratierte Box.");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BoxError("Bitte einen Monat wählen.");
  const ids = items.map((i) => i.variantId);
  if (new Set(ids).size !== ids.length) throw new BoxError("Jeden Artikel nur einmal eintragen.");
  if (items.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 99))
    throw new BoxError("Menge 1 bis 99.");
  if (ids.length > 0) {
    // Nur echte Artikel, keine Boxen in der Box
    const valid = await tx
      .select({ id: variants.id })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(and(inArray(variants.id, ids), isNull(products.box), eq(products.isSet, false)));
    if (valid.length !== ids.length)
      throw new BoxError("Bitte nur Artikel aus dem Sortiment wählen.");
  }
  await tx
    .delete(boxContents)
    .where(and(eq(boxContents.productId, productId), eq(boxContents.month, month)));
  if (items.length > 0)
    await tx
      .insert(boxContents)
      .values(items.map((i, position) => ({ tenantId, productId, month, position, ...i })));
}

/** Artikel, die in eine kuratierte Box dürfen (für die Planung im Admin) */
export async function boxCandidates(tx: Tx): Promise<BoxOption[]> {
  const rows = await tx
    .select({ variant: variants, title: products.title, options: products.options })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(and(isNull(products.box), eq(products.isSet, false), eq(products.delivery, "ship")))
    .orderBy(asc(products.title), asc(variants.position))
    .limit(300);
  return rows.map(({ variant, title, options }) => {
    const label = variantLabel(variant.optionValues, options);
    return {
      variantId: variant.id,
      title: label ? `${title} (${label})` : title,
      price: variant.priceGross,
      stock: 0,
    };
  });
}

export interface PackedBox {
  /** null = keine Box; leer bei Artikeln ohne Versand (nichts vom Lager) */
  items: BoxItem[] | null;
  /** Wie oft die Box gepackt werden kann (bei Boxen statt des eigenen Bestands) */
  stock: number | null;
  /** Warum sie gerade nicht geht, z. B. Inhalt nicht geplant */
  problem: string | null;
  /** Wird versendet (kostet Versand); false bei Lieferart „ohne Versand“ (S8) */
  ships: boolean;
}

/**
 * Inhalt einer Box für eine Lieferung am `date`: die Auswahl des Kunden bzw. der Monatsinhalt.
 * Ohne Box: alles null. Artikel ohne Versand (S8) packen nichts: Inhalt leer, Bestand unbegrenzt.
 */
export async function packBox(
  tx: Tx,
  variantId: string,
  selection: BoxItem[] | null,
  date: Date,
): Promise<PackedBox> {
  const [row] = await tx
    .select({
      box: products.box,
      productId: products.id,
      delivery: products.delivery,
      isSet: products.isSet,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.id, variantId));
  if (row?.delivery === "none")
    return { items: [], stock: UNLIMITED_STOCK, problem: null, ships: false };
  // Set (Phase J): wie eine Box mit festem Inhalt, auch einzeln kaufbar
  if (row?.isSet) {
    const items = await setContents(tx, variantId);
    if (items.length === 0)
      return { items, stock: 0, ships: true, problem: "Der Inhalt des Sets steht noch nicht fest" };
    const stock = await stockForVariants(
      tx,
      items.map((i) => i.variantId),
    );
    return { items, stock: boxStock(items, stock), problem: null, ships: true };
  }
  const box = row?.box;
  if (!box) return { items: null, stock: null, problem: null, ships: true };
  const items =
    box.kind === "pick"
      ? (selection ?? [])
      : await curatedContents(tx, row.productId, boxMonth(date));
  if (items.length === 0)
    return {
      items,
      stock: 0,
      ships: true,
      problem:
        box.kind === "pick"
          ? "Bitte die Box zusammenstellen"
          : `Inhalt für ${describeMonth(boxMonth(date))} steht noch nicht fest`,
    };
  const stock = await stockForVariants(
    tx,
    items.map((i) => i.variantId),
  );
  return { items, stock: boxStock(items, stock), problem: null, ships: true };
}

/** Bestand der Inhalte buchen (Verkauf: negativ, Storno: positiv) */
export async function bookBox(
  tx: Tx,
  tenantId: string,
  items: BoxItem[],
  boxes: number,
  reason: "sale" | "cancellation" | "return",
  orderId: string,
  note: string,
): Promise<void> {
  for (const item of items) {
    await bookStock(tx, tenantId, {
      variantId: item.variantId,
      quantity: (reason === "sale" ? -1 : 1) * item.quantity * boxes,
      reason,
      orderId,
      note,
    });
  }
}

/** Box-Einstellung eines Artikels setzen; null = normaler Artikel */
export async function setProductBox(tx: Tx, productId: string, config: BoxConfig | null) {
  if (config) {
    const issue = boxConfigIssue(config);
    if (issue) throw new BoxError(issue);
    const [row] = await tx
      .select({ delivery: products.delivery, isSet: products.isSet })
      .from(products)
      .where(eq(products.id, productId));
    if (row?.delivery === "none")
      throw new BoxError(
        "Eine Box wird versendet – erst die Lieferart auf „Wird versendet“ stellen.",
      );
    if (row?.isSet) throw new BoxError("Ein Set kann keine Abo-Box sein.");
  }
  const rows = await tx
    .update(products)
    .set({ box: config, updatedAt: new Date() })
    .where(eq(products.id, productId))
    .returning({ id: products.id });
  return rows.length > 0;
}

/**
 * Lieferart eines Artikels setzen (S8). „Ohne Versand“: kein Lager, kein Porto, die Bestellung
 * ist mit der Zahlung erledigt – für Mitgliedschaften. Boxen werden immer versendet.
 */
export async function setProductDelivery(
  tx: Tx,
  productId: string,
  delivery: ProductDelivery,
  /** Nur für Mitglieder (S8); fehlt = unverändert */
  membersOnly?: boolean,
) {
  const [row] = await tx
    .select({ box: products.box, isSet: products.isSet })
    .from(products)
    .where(eq(products.id, productId));
  if (!row) return false;
  if (delivery === "none" && row.box)
    throw new BoxError("Eine Box wird versendet – erst die Box-Einstellung entfernen.");
  if (delivery === "none" && row.isSet)
    throw new BoxError("Ein Set wird versendet – erst die Set-Einstellung entfernen.");
  await tx
    .update(products)
    .set({ delivery, membersOnly, updatedAt: new Date() })
    .where(eq(products.id, productId));
  return true;
}
