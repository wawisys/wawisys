import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import { variantLabel, type OptionValues, type ProductOption } from "../catalog-rules.js";
import {
  COVERAGE_CHOICES,
  DEFAULT_COVERAGE_DAYS,
  averageShelfLife,
  lowSalesData,
  reorderPlan,
  reorderSteps,
  salesWindowDays,
  SHELF_LIFE_SAMPLES,
  seasonFactor,
  YEAR_DAYS,
  SALES_WINDOW_DAYS,
} from "../reorder-rules.js";
import {
  products,
  purchaseOrderLines,
  purchaseOrders,
  purchaseSettings,
  stockLevels,
  stockMovements,
  orderItems,
  stockBatches,
  supplierItems,
  suppliers,
  variants,
  warehouses,
  type PurchaseStatus,
} from "../schema/index.js";
import { bookStock } from "./stock.js";
import { subscriptionNeeds } from "./subscription-planning.js";

/*
 * Einkauf (Phase K): Lieferanten, Einkaufsdaten je Variante, Bestellungen beim Lieferanten,
 * Wareneingang und Bestellvorschlag. Alle Funktionen erwarten withTenant. Fehler mit deutscher
 * Meldung als PurchaseError.
 */

export class PurchaseError extends Error {}

export type Supplier = typeof suppliers.$inferSelect;
export type PurchaseOrder = typeof purchaseOrders.$inferSelect;
export type PurchaseOrderLine = typeof purchaseOrderLines.$inferSelect;

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  draft: "Entwurf",
  ordered: "Bestellt",
  partial: "Teilweise geliefert",
  done: "Erledigt",
  cancelled: "Storniert",
};

/** Noch offen: zählt im Bestellvorschlag als „schon bestellt“ */
const OPEN_STATUSES: PurchaseStatus[] = ["draft", "ordered", "partial"];

/** „EK-1001“ */
export const purchaseNumber = (number: number) => `EK-${number}`;
const FIRST_PURCHASE_NUMBER = 1001;

const escapeLike = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const variantTitle = (title: string, optionValues: OptionValues, options: ProductOption[]) => {
  const label = variantLabel(optionValues, options);
  return label ? `${title} (${label})` : title;
};

// ------------------------------------------------------------------ Lieferanten

export interface SupplierInput {
  id?: string | undefined;
  name: string;
  contactName: string;
  email: string | null;
  phone: string;
  customerNumber: string;
  /** Anschrift fürs Bestell-PDF; fehlt sie, bleibt sie leer */
  street?: string;
  postalCode?: string;
  city?: string;
  country?: string;
  leadTimeDays: number | null;
  notes: string;
  active: boolean;
}

export interface SupplierListItem extends Supplier {
  itemCount: number;
  openOrders: number;
}

export async function listSuppliers(
  tx: Tx,
  filter: { q?: string | undefined; activeOnly?: boolean } = {},
): Promise<SupplierListItem[]> {
  const conditions: SQL[] = [];
  if (filter.activeOnly) conditions.push(eq(suppliers.active, true));
  const q = filter.q?.trim();
  if (q) {
    const pattern = escapeLike(q);
    conditions.push(
      or(
        ilike(suppliers.name, pattern),
        ilike(suppliers.email, pattern),
        ilike(suppliers.customerNumber, pattern),
      )!,
    );
  }
  const rows = await tx
    .select({
      supplier: suppliers,
      itemCount: sql<number>`(select count(*)::int from ${supplierItems} i where i.supplier_id = ${suppliers.id})`,
      openOrders: sql<number>`(select count(*)::int from ${purchaseOrders} o
        where o.supplier_id = ${suppliers.id} and o.status in ('draft', 'ordered', 'partial'))`,
    })
    .from(suppliers)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(suppliers.active), asc(sql`lower(${suppliers.name})`));
  return rows.map((r) => ({ ...r.supplier, itemCount: r.itemCount, openOrders: r.openOrders }));
}

export async function getSupplier(tx: Tx, id: string): Promise<Supplier | null> {
  const [row] = await tx.select().from(suppliers).where(eq(suppliers.id, id));
  return row ?? null;
}

/** Anlegen oder ändern; gibt die ID zurück. Name je Firma eindeutig (ohne Groß/klein). */
export async function saveSupplier(
  tx: Tx,
  tenantId: string,
  input: SupplierInput,
): Promise<string> {
  const values = {
    name: input.name.trim(),
    contactName: input.contactName.trim(),
    email: input.email?.trim().toLowerCase() || null,
    phone: input.phone.trim(),
    customerNumber: input.customerNumber.trim(),
    street: input.street?.trim() ?? "",
    postalCode: input.postalCode?.trim() ?? "",
    city: input.city?.trim() ?? "",
    country: input.country?.trim().toUpperCase() || "DE",
    leadTimeDays: input.leadTimeDays,
    notes: input.notes.trim(),
    active: input.active,
  };
  const [taken] = await tx
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(
      and(
        sql`lower(${suppliers.name}) = lower(${values.name})`,
        input.id ? ne(suppliers.id, input.id) : undefined,
      ),
    );
  if (taken) throw new PurchaseError("Einen Lieferanten mit diesem Namen gibt es schon.");
  if (input.id) {
    const rows = await tx
      .update(suppliers)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(suppliers.id, input.id))
      .returning({ id: suppliers.id });
    if (rows.length === 0) throw new PurchaseError("Lieferant nicht gefunden.");
    return input.id;
  }
  const [row] = await tx
    .insert(suppliers)
    .values({ tenantId, ...values })
    .returning({ id: suppliers.id });
  return row!.id;
}

/** Löschen geht nur ohne Bestellungen – sonst deaktivieren (die Bestellungen bleiben lesbar) */
export async function deleteSupplier(tx: Tx, id: string): Promise<void> {
  const [used] = await tx
    .select({ id: purchaseOrders.id })
    .from(purchaseOrders)
    .where(eq(purchaseOrders.supplierId, id))
    .limit(1);
  if (used)
    throw new PurchaseError(
      "Für diesen Lieferanten gibt es Bestellungen – statt zu löschen bitte deaktivieren.",
    );
  await tx.delete(suppliers).where(eq(suppliers.id, id));
}

// ------------------------------------------------------------------ Einkaufsdaten je Variante

export interface SupplierItemInput {
  supplierId: string;
  variantId: string;
  supplierSku: string;
  purchasePrice: number | null;
  minQuantity: number;
  /** Haltbarkeit bei Lieferung in Tagen (Sprint 7); undefined = unverändert lassen */
  shelfLifeDays?: number | null;
  preferred: boolean;
}

export interface SupplierItemView {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierActive: boolean;
  variantId: string;
  productId: string;
  title: string;
  sku: string;
  supplierSku: string;
  purchasePrice: number | null;
  minQuantity: number;
  shelfLifeDays: number | null;
  preferred: boolean;
  onHand: number;
}

function supplierItemQuery(tx: Tx) {
  return tx
    .select({
      id: supplierItems.id,
      supplierId: supplierItems.supplierId,
      supplierName: suppliers.name,
      supplierActive: suppliers.active,
      variantId: supplierItems.variantId,
      productId: products.id,
      productTitle: products.title,
      options: products.options,
      optionValues: variants.optionValues,
      sku: variants.sku,
      supplierSku: supplierItems.supplierSku,
      purchasePrice: supplierItems.purchasePrice,
      minQuantity: supplierItems.minQuantity,
      shelfLifeDays: supplierItems.shelfLifeDays,
      preferred: supplierItems.preferred,
      onHand: sql<number>`coalesce(${stockLevels.onHand}, 0)`,
    })
    .from(supplierItems)
    .innerJoin(suppliers, eq(suppliers.id, supplierItems.supplierId))
    .innerJoin(variants, eq(variants.id, supplierItems.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, supplierItems.variantId));
}

type SupplierItemRow = Awaited<ReturnType<ReturnType<typeof supplierItemQuery>["execute"]>>[number];

const toItemView = ({
  productTitle,
  options,
  optionValues,
  ...r
}: SupplierItemRow): SupplierItemView => ({
  ...r,
  title: variantTitle(productTitle, optionValues, options),
  onHand: Number(r.onHand),
});

/** Artikel eines Lieferanten */
export async function itemsOfSupplier(tx: Tx, supplierId: string): Promise<SupplierItemView[]> {
  const rows = await supplierItemQuery(tx)
    .where(eq(supplierItems.supplierId, supplierId))
    .orderBy(asc(products.title), asc(variants.position));
  return rows.map(toItemView);
}

/** Lieferanten einer Variante, Hauptlieferant zuerst */
export async function suppliersOfVariant(tx: Tx, variantId: string): Promise<SupplierItemView[]> {
  const rows = await supplierItemQuery(tx)
    .where(eq(supplierItems.variantId, variantId))
    .orderBy(desc(supplierItems.preferred), asc(suppliers.name));
  return rows.map(toItemView);
}

/** Einkaufsdaten speichern (je Lieferant und Variante einmal); Hauptlieferant ist höchstens einer */
export async function saveSupplierItem(
  tx: Tx,
  tenantId: string,
  input: SupplierItemInput,
): Promise<void> {
  const [variant] = await tx
    .select({
      isSet: products.isSet,
      assembled: products.assembled,
      delivery: products.delivery,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.id, input.variantId));
  if (!variant) throw new PurchaseError("Artikel nicht gefunden.");
  if (variant.isSet)
    throw new PurchaseError("Ein Set wird nicht eingekauft – bitte seine Inhalte zuordnen.");
  if (variant.assembled)
    throw new PurchaseError(
      "Ein vorproduzierter Artikel wird gefertigt, nicht eingekauft – bitte seine Inhalte zuordnen.",
    );
  if (variant.delivery === "none")
    throw new PurchaseError("Artikel ohne Versand haben kein Lager und werden nicht eingekauft.");
  if (!(await getSupplier(tx, input.supplierId)))
    throw new PurchaseError("Lieferant nicht gefunden.");
  // Der einzige Lieferant ist automatisch der Hauptlieferant
  const others = await tx
    .select({ id: supplierItems.id })
    .from(supplierItems)
    .where(
      and(
        eq(supplierItems.variantId, input.variantId),
        ne(supplierItems.supplierId, input.supplierId),
      ),
    );
  const preferred = input.preferred || others.length === 0;
  if (preferred)
    await tx
      .update(supplierItems)
      .set({ preferred: false })
      .where(eq(supplierItems.variantId, input.variantId));
  const values = {
    supplierSku: input.supplierSku.trim(),
    purchasePrice: input.purchasePrice,
    minQuantity: input.minQuantity,
    ...(input.shelfLifeDays !== undefined ? { shelfLifeDays: input.shelfLifeDays } : {}),
    preferred,
    updatedAt: new Date(),
  };
  await tx
    .insert(supplierItems)
    .values({ tenantId, supplierId: input.supplierId, variantId: input.variantId, ...values })
    .onConflictDoUpdate({
      target: [supplierItems.supplierId, supplierItems.variantId],
      set: values,
    });
}

/* Lieferanten-Spalten im Artikel-Import (Sprint K5) */

/** Welche der Namen gibt es schon als Lieferant (ohne Groß-/Kleinschreibung)? */
export async function existingSupplierNames(tx: Tx, names: string[]): Promise<Set<string>> {
  if (names.length === 0) return new Set();
  const rows = await tx
    .select({ name: sql<string>`lower(${suppliers.name})` })
    .from(suppliers)
    .where(
      inArray(
        sql`lower(${suppliers.name})`,
        names.map((n) => n.trim().toLowerCase()),
      ),
    );
  return new Set(rows.map((r) => r.name));
}

/**
 * Einkaufsdaten aus dem Import: Lieferant per Name finden oder anlegen, dann die Zuordnung
 * anlegen bzw. überschreiben – leere Felder (null) lassen den alten Wert stehen. Gibt zurück, ob
 * der Lieferant neu ist. Wirft PurchaseError (z. B. Artikel ohne Versand).
 */
export async function importSupplierItem(
  tx: Tx,
  tenantId: string,
  variantId: string,
  input: {
    name: string;
    supplierSku: string | null;
    purchasePrice: number | null;
    minQuantity: number | null;
    preferred: boolean | null;
  },
): Promise<{ supplierCreated: boolean }> {
  const name = input.name.trim().replace(/\s+/g, " ");
  const [found] = await tx
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(sql`lower(${suppliers.name}) = lower(${name})`);
  const supplierId =
    found?.id ??
    (await saveSupplier(tx, tenantId, {
      name,
      contactName: "",
      email: null,
      phone: "",
      customerNumber: "",
      leadTimeDays: null,
      notes: "",
      active: true,
    }));
  const [existing] = await tx
    .select()
    .from(supplierItems)
    .where(and(eq(supplierItems.supplierId, supplierId), eq(supplierItems.variantId, variantId)));
  await saveSupplierItem(tx, tenantId, {
    supplierId,
    variantId,
    supplierSku: input.supplierSku ?? existing?.supplierSku ?? "",
    purchasePrice: input.purchasePrice ?? existing?.purchasePrice ?? null,
    minQuantity: input.minQuantity ?? existing?.minQuantity ?? 1,
    preferred: input.preferred ?? existing?.preferred ?? false,
  });
  return { supplierCreated: !found };
}

/* Lieferanten per Datei (Sprint K6) */

/** Stammdaten aus einer Datei; fehlende Felder (undefined) lassen den alten Wert stehen */
export interface SupplierImportInput {
  name: string;
  contactName?: string | undefined;
  email?: string | undefined;
  phone?: string | undefined;
  customerNumber?: string | undefined;
  street?: string | undefined;
  postalCode?: string | undefined;
  city?: string | undefined;
  country?: string | undefined;
  leadTimeDays?: number | undefined;
  notes?: string | undefined;
  active?: boolean | undefined;
}

/** Vorhandene Lieferanten zu den Namen: lower(Name) → Name, wie er hier steht */
export async function supplierNamesByKey(tx: Tx, names: string[]): Promise<Map<string, string>> {
  if (names.length === 0) return new Map();
  const rows = await tx
    .select({ name: suppliers.name })
    .from(suppliers)
    .where(
      inArray(
        sql`lower(${suppliers.name})`,
        names.map((n) => n.trim().toLowerCase()),
      ),
    );
  return new Map(rows.map((r) => [r.name.toLowerCase(), r.name]));
}

/**
 * Lieferant per Name (ohne Groß-/Kleinschreibung) ergänzen oder anlegen. Der Name bleibt in der
 * vorhandenen Schreibweise; was in der Datei fehlt, bleibt, wie es ist.
 */
export async function importSupplier(
  tx: Tx,
  tenantId: string,
  input: SupplierImportInput,
): Promise<{ id: string; created: boolean }> {
  const name = input.name.trim().replace(/\s+/g, " ");
  const [found] = await tx
    .select()
    .from(suppliers)
    .where(sql`lower(${suppliers.name}) = lower(${name})`);
  const id = await saveSupplier(tx, tenantId, {
    id: found?.id,
    name: found?.name ?? name,
    contactName: input.contactName ?? found?.contactName ?? "",
    email: input.email ?? found?.email ?? null,
    phone: input.phone ?? found?.phone ?? "",
    customerNumber: input.customerNumber ?? found?.customerNumber ?? "",
    street: input.street ?? found?.street ?? "",
    postalCode: input.postalCode ?? found?.postalCode ?? "",
    city: input.city ?? found?.city ?? "",
    country: input.country ?? found?.country ?? "DE",
    leadTimeDays: input.leadTimeDays ?? found?.leadTimeDays ?? null,
    notes: input.notes ?? found?.notes ?? "",
    active: input.active ?? found?.active ?? true,
  });
  return { id, created: !found };
}

export async function removeSupplierItem(tx: Tx, id: string): Promise<void> {
  const [removed] = await tx
    .delete(supplierItems)
    .where(eq(supplierItems.id, id))
    .returning({ variantId: supplierItems.variantId, preferred: supplierItems.preferred });
  // War es der Hauptlieferant und bleibt genau einer übrig, wird der es
  if (removed?.preferred) {
    const rest = await tx
      .select({ id: supplierItems.id })
      .from(supplierItems)
      .where(eq(supplierItems.variantId, removed.variantId));
    if (rest.length === 1)
      await tx
        .update(supplierItems)
        .set({ preferred: true })
        .where(eq(supplierItems.id, rest[0]!.id));
  }
}

export async function setTargetStock(tx: Tx, variantId: string, targetStock: number | null) {
  await tx.update(variants).set({ targetStock }).where(eq(variants.id, variantId));
}

/** Varianten zum Zuordnen (keine Sets oder vorproduzierten, nur versendete Artikel) */
export async function purchasableVariants(tx: Tx, q?: string) {
  const conditions: SQL[] = [
    eq(products.isSet, false),
    eq(products.assembled, false),
    eq(products.delivery, "ship"),
  ];
  if (q?.trim()) {
    const pattern = escapeLike(q.trim());
    conditions.push(or(ilike(products.title, pattern), ilike(variants.sku, pattern))!);
  }
  const rows = await tx
    .select({
      variantId: variants.id,
      sku: variants.sku,
      title: products.title,
      options: products.options,
      optionValues: variants.optionValues,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(and(...conditions))
    .orderBy(asc(products.title), asc(variants.position))
    .limit(500);
  return rows.map(({ options, optionValues, ...r }) => ({
    ...r,
    title: variantTitle(r.title, optionValues, options),
  }));
}

// ------------------------------------------------------------------ Bestellungen

export interface PurchaseOrderListItem {
  id: string;
  number: number;
  status: PurchaseStatus;
  supplierId: string;
  supplierName: string;
  expectedAt: string | null;
  orderedAt: Date | null;
  createdAt: Date;
  lineCount: number;
  /** Summe netto in Cent (Positionen ohne Preis zählen 0) */
  totalNet: number;
  openQuantity: number;
}

export async function listPurchaseOrders(
  tx: Tx,
  filter: { status?: PurchaseStatus | "open" | undefined; supplierId?: string | undefined } = {},
): Promise<PurchaseOrderListItem[]> {
  const conditions: SQL[] = [];
  if (filter.status === "open") conditions.push(inArray(purchaseOrders.status, OPEN_STATUSES));
  else if (filter.status) conditions.push(eq(purchaseOrders.status, filter.status));
  if (filter.supplierId) conditions.push(eq(purchaseOrders.supplierId, filter.supplierId));
  const rows = await tx
    .select({
      id: purchaseOrders.id,
      number: purchaseOrders.number,
      status: purchaseOrders.status,
      supplierId: purchaseOrders.supplierId,
      supplierName: suppliers.name,
      expectedAt: purchaseOrders.expectedAt,
      orderedAt: purchaseOrders.orderedAt,
      createdAt: purchaseOrders.createdAt,
      lineCount: sql<number>`(select count(*)::int from ${purchaseOrderLines} l where l.purchase_order_id = ${purchaseOrders.id})`,
      totalNet: sql<number>`(select coalesce(sum(l.quantity * coalesce(l.price, 0)), 0)::int from ${purchaseOrderLines} l where l.purchase_order_id = ${purchaseOrders.id})`,
      openQuantity: sql<number>`(select coalesce(sum(greatest(l.quantity - l.received, 0)), 0)::int from ${purchaseOrderLines} l where l.purchase_order_id = ${purchaseOrders.id})`,
    })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(purchaseOrders.number))
    .limit(200);
  return rows;
}

export interface PurchaseOrderDetail {
  order: PurchaseOrder;
  supplier: Supplier;
  warehouseName: string | null;
  lines: (PurchaseOrderLine & { productId: string | null; onHand: number | null })[];
  totalNet: number;
}

export async function getPurchaseOrder(tx: Tx, id: string): Promise<PurchaseOrderDetail | null> {
  const [row] = await tx
    .select({ order: purchaseOrders, supplier: suppliers, warehouseName: warehouses.name })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .leftJoin(warehouses, eq(warehouses.id, purchaseOrders.warehouseId))
    .where(eq(purchaseOrders.id, id));
  if (!row) return null;
  const lines = await tx
    .select({
      line: purchaseOrderLines,
      productId: variants.productId,
      onHand: stockLevels.onHand,
    })
    .from(purchaseOrderLines)
    .leftJoin(variants, eq(variants.id, purchaseOrderLines.variantId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, purchaseOrderLines.variantId))
    .where(eq(purchaseOrderLines.purchaseOrderId, id))
    .orderBy(asc(purchaseOrderLines.position), asc(purchaseOrderLines.createdAt));
  const mapped = lines.map((l) => ({
    ...l.line,
    productId: l.productId,
    onHand: l.line.variantId ? (l.onHand ?? 0) : null,
  }));
  return {
    order: row.order,
    supplier: row.supplier,
    warehouseName: row.warehouseName,
    lines: mapped,
    totalNet: mapped.reduce((sum, l) => sum + l.quantity * (l.price ?? 0), 0),
  };
}

async function lockedOrder(tx: Tx, id: string): Promise<PurchaseOrder> {
  const [order] = await tx
    .select()
    .from(purchaseOrders)
    .where(eq(purchaseOrders.id, id))
    .for("update");
  if (!order) throw new PurchaseError("Bestellung nicht gefunden.");
  return order;
}

/** Snapshot einer Position: SKU, Titel, Lieferanten-Artikelnummer und EK aus den Einkaufsdaten */
export async function lineValues(tx: Tx, supplierId: string, variantId: string) {
  const [row] = await tx
    .select({
      sku: variants.sku,
      title: products.title,
      options: products.options,
      optionValues: variants.optionValues,
      isSet: products.isSet,
      assembled: products.assembled,
      delivery: products.delivery,
      supplierSku: supplierItems.supplierSku,
      price: supplierItems.purchasePrice,
      minQuantity: supplierItems.minQuantity,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(
      supplierItems,
      and(eq(supplierItems.variantId, variants.id), eq(supplierItems.supplierId, supplierId)),
    )
    .where(eq(variants.id, variantId));
  if (!row) throw new PurchaseError("Artikel nicht gefunden.");
  if (row.isSet)
    throw new PurchaseError("Ein Set wird nicht eingekauft – bitte seine Inhalte bestellen.");
  if (row.assembled)
    throw new PurchaseError(
      "Ein vorproduzierter Artikel wird gefertigt – bitte seine Inhalte bestellen.",
    );
  if (row.delivery === "none")
    throw new PurchaseError("Artikel ohne Versand werden nicht eingekauft.");
  return {
    sku: row.sku,
    title: variantTitle(row.title, row.optionValues, row.options),
    supplierSku: row.supplierSku ?? "",
    price: row.price ?? null,
    minQuantity: row.minQuantity ?? 1,
  };
}

/** Neue Bestellung als Entwurf; Positionen gleicher Variante werden zusammengefasst */
export async function createPurchaseOrder(
  tx: Tx,
  tenantId: string,
  input: {
    supplierId: string;
    lines: { variantId: string; quantity: number }[];
    userId?: string | null;
    /** Vom KI Automat angelegt (Nachbestellen, M21), ggf. mit eigener Adresse */
    reorder?: { mailTo: string | null };
  },
): Promise<{ id: string; number: number }> {
  const supplier = await getSupplier(tx, input.supplierId);
  if (!supplier) throw new PurchaseError("Lieferant nicht gefunden.");
  if (!supplier.active) throw new PurchaseError("Der Lieferant ist deaktiviert.");
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`purchase_number:${tenantId}`}))`);
  const [max] = await tx
    .select({ n: sql<number | null>`max(${purchaseOrders.number})` })
    .from(purchaseOrders);
  const number = Math.max((max?.n ?? 0) + 1, FIRST_PURCHASE_NUMBER);
  const [order] = await tx
    .insert(purchaseOrders)
    .values({
      tenantId,
      number,
      supplierId: supplier.id,
      createdBy: input.userId ?? null,
      origin: input.reorder ? "reorder" : "manual",
      mailTo: input.reorder?.mailTo ?? null,
    })
    .returning({ id: purchaseOrders.id });
  for (const line of input.lines) await addPurchaseLine(tx, tenantId, order!.id, line);
  return { id: order!.id, number };
}

function assertQuantity(quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000)
    throw new PurchaseError("Menge 1 bis 1.000.000.");
}

/** Position hinzufügen (nur im Entwurf); gibt es die Variante schon, wird die Menge erhöht */
export async function addPurchaseLine(
  tx: Tx,
  tenantId: string,
  orderId: string,
  line: { variantId: string; quantity: number },
): Promise<void> {
  assertQuantity(line.quantity);
  const order = await lockedOrder(tx, orderId);
  if (order.status !== "draft") throw new PurchaseError("Nur Entwürfe lassen sich ändern.");
  const [existing] = await tx
    .select({ id: purchaseOrderLines.id, quantity: purchaseOrderLines.quantity })
    .from(purchaseOrderLines)
    .where(
      and(
        eq(purchaseOrderLines.purchaseOrderId, orderId),
        eq(purchaseOrderLines.variantId, line.variantId),
      ),
    );
  if (existing) {
    await tx
      .update(purchaseOrderLines)
      .set({ quantity: existing.quantity + line.quantity })
      .where(eq(purchaseOrderLines.id, existing.id));
    return;
  }
  const values = await lineValues(tx, order.supplierId, line.variantId);
  const [count] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(purchaseOrderLines)
    .where(eq(purchaseOrderLines.purchaseOrderId, orderId));
  if ((count?.n ?? 0) >= 500) throw new PurchaseError("Höchstens 500 Positionen je Bestellung.");
  await tx.insert(purchaseOrderLines).values({
    tenantId,
    purchaseOrderId: orderId,
    variantId: line.variantId,
    sku: values.sku,
    title: values.title,
    supplierSku: values.supplierSku,
    quantity: line.quantity,
    price: values.price,
    position: count?.n ?? 0,
  });
}

/** Menge und EK einer Position ändern (nur im Entwurf) */
export async function updatePurchaseLine(
  tx: Tx,
  lineId: string,
  values: { quantity: number; price: number | null },
): Promise<void> {
  assertQuantity(values.quantity);
  if (values.price !== null && (!Number.isInteger(values.price) || values.price < 0))
    throw new PurchaseError("Bitte einen gültigen Preis angeben.");
  const [line] = await tx
    .select({ orderId: purchaseOrderLines.purchaseOrderId })
    .from(purchaseOrderLines)
    .where(eq(purchaseOrderLines.id, lineId));
  if (!line) throw new PurchaseError("Position nicht gefunden.");
  const order = await lockedOrder(tx, line.orderId);
  if (order.status !== "draft") throw new PurchaseError("Nur Entwürfe lassen sich ändern.");
  await tx.update(purchaseOrderLines).set(values).where(eq(purchaseOrderLines.id, lineId));
}

export async function removePurchaseLine(tx: Tx, lineId: string): Promise<void> {
  const [line] = await tx
    .select({ orderId: purchaseOrderLines.purchaseOrderId })
    .from(purchaseOrderLines)
    .where(eq(purchaseOrderLines.id, lineId));
  if (!line) return;
  const order = await lockedOrder(tx, line.orderId);
  if (order.status !== "draft") throw new PurchaseError("Nur Entwürfe lassen sich ändern.");
  await tx.delete(purchaseOrderLines).where(eq(purchaseOrderLines.id, lineId));
}

/** Notiz, erwartetes Lieferdatum und Ziel-Lager (bis zum ersten Wareneingang) */
export async function setPurchaseOrderDetails(
  tx: Tx,
  id: string,
  values: {
    note: string;
    expectedAt: string | null;
    warehouseId: string | null;
    showPrices?: boolean;
  },
): Promise<void> {
  const order = await lockedOrder(tx, id);
  if (order.status === "done" || order.status === "cancelled")
    throw new PurchaseError("Die Bestellung ist abgeschlossen.");
  if (values.warehouseId) {
    const [warehouse] = await tx
      .select({ id: warehouses.id })
      .from(warehouses)
      .where(eq(warehouses.id, values.warehouseId));
    if (!warehouse) throw new PurchaseError("Lager nicht gefunden.");
  }
  await tx
    .update(purchaseOrders)
    .set({ ...values, note: values.note.trim(), updatedAt: new Date() })
    .where(eq(purchaseOrders.id, id));
}

/**
 * Bestellung ist aus wawisys an den Lieferanten gegangen (Mail mit PDF): Zeitpunkt und Empfänger
 * festhalten; ein Entwurf gilt damit als bestellt. Erneut senden geht, solange sie offen ist.
 */
export async function markPurchaseSent(
  tx: Tx,
  id: string,
  to: string,
  now = new Date(),
): Promise<void> {
  const order = await lockedOrder(tx, id);
  if (order.status === "done" || order.status === "cancelled")
    throw new PurchaseError("Die Bestellung ist abgeschlossen.");
  if (order.status === "draft") await markPurchaseOrdered(tx, id, now);
  await tx
    .update(purchaseOrders)
    .set({ sentAt: now, sentTo: to, sendError: null, updatedAt: now })
    .where(eq(purchaseOrders.id, id));
}

/** Entwurf → bestellt; erwartetes Datum aus der Lieferzeit, wenn keins gesetzt ist */
export async function markPurchaseOrdered(tx: Tx, id: string, now = new Date()): Promise<void> {
  const order = await lockedOrder(tx, id);
  if (order.status !== "draft") throw new PurchaseError("Die Bestellung ist schon bestellt.");
  const [lines] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(purchaseOrderLines)
    .where(eq(purchaseOrderLines.purchaseOrderId, id));
  if (!lines?.n) throw new PurchaseError("Die Bestellung hat noch keine Positionen.");
  const supplier = await getSupplier(tx, order.supplierId);
  const expectedAt =
    order.expectedAt ??
    (supplier?.leadTimeDays != null
      ? new Date(now.getTime() + supplier.leadTimeDays * 86_400_000).toLocaleDateString("sv-SE", {
          timeZone: "Europe/Berlin",
        })
      : null);
  await tx
    .update(purchaseOrders)
    .set({ status: "ordered", orderedAt: now, expectedAt, updatedAt: now })
    .where(eq(purchaseOrders.id, id));
}

/** Entwurf löschen */
export async function deletePurchaseOrder(tx: Tx, id: string): Promise<void> {
  const order = await lockedOrder(tx, id);
  if (order.status !== "draft")
    throw new PurchaseError("Nur Entwürfe lassen sich löschen – sonst stornieren.");
  await tx.delete(purchaseOrders).where(eq(purchaseOrders.id, id));
}

/** Bestellt, aber nichts geliefert → storniert; teilweise geliefert → erledigt (Rest kommt nicht) */
export async function closePurchaseOrder(
  tx: Tx,
  id: string,
  now = new Date(),
): Promise<PurchaseStatus> {
  const order = await lockedOrder(tx, id);
  if (order.status !== "ordered" && order.status !== "partial")
    throw new PurchaseError("Nur offene Bestellungen lassen sich abschließen.");
  const status: PurchaseStatus = order.status === "ordered" ? "cancelled" : "done";
  await tx
    .update(purchaseOrders)
    .set({ status, closedAt: now, updatedAt: now })
    .where(eq(purchaseOrders.id, id));
  return status;
}

/**
 * Wareneingang: Mengen je Position einbuchen (Grund „Wareneingang“, im Ziel-Lager der Bestellung
 * bzw. dem gewählten). Mehr als bestellt geht (Überlieferung). Sind alle Positionen voll da, ist die
 * Bestellung erledigt, sonst teilweise geliefert. Gibt den neuen Status zurück.
 */
export async function receivePurchaseOrder(
  tx: Tx,
  tenantId: string,
  id: string,
  input: {
    /** batch: Charge und MHD (M2), Pflicht bei Artikeln mit Chargenpflicht */
    lines: {
      lineId: string;
      quantity: number;
      batch?: { number: string; bestBefore: string | null } | null;
    }[];
    warehouseId?: string | null;
    userId?: string | null;
  },
  now = new Date(),
): Promise<PurchaseStatus> {
  const order = await lockedOrder(tx, id);
  if (order.status !== "ordered" && order.status !== "partial")
    throw new PurchaseError(
      order.status === "draft"
        ? "Erst als bestellt markieren, dann den Wareneingang buchen."
        : "Die Bestellung ist abgeschlossen.",
    );
  const lines = await tx
    .select()
    .from(purchaseOrderLines)
    .where(eq(purchaseOrderLines.purchaseOrderId, id));
  const byId = new Map(lines.map((l) => [l.id, l]));
  const booked = input.lines.filter((l) => l.quantity !== 0);
  if (booked.length === 0) throw new PurchaseError("Bitte mindestens eine Menge eintragen.");
  const warehouseId = input.warehouseId ?? order.warehouseId ?? null;
  const tracked = await trackedVariants(
    tx,
    lines.flatMap((l) => (l.variantId ? [l.variantId] : [])),
  );
  for (const entry of booked) {
    const line = byId.get(entry.lineId);
    if (!line) throw new PurchaseError("Position gehört nicht zu dieser Bestellung.");
    if (!Number.isInteger(entry.quantity) || entry.quantity < 0 || entry.quantity > 1_000_000)
      throw new PurchaseError("Bitte nur ganze Mengen ab 0.");
    if (!line.variantId)
      throw new PurchaseError(`${line.sku}: Den Artikel gibt es nicht mehr – nicht einbuchbar.`);
    if (entry.quantity === 0) continue;
    if (tracked.has(line.variantId) && !entry.batch?.number.trim())
      throw new PurchaseError(`${line.sku}: Bitte Charge und MHD angeben (Chargenpflicht).`);
    await bookStock(tx, tenantId, {
      variantId: line.variantId,
      quantity: entry.quantity,
      reason: "receipt",
      warehouseId,
      batch: entry.batch?.number.trim() ? entry.batch : null,
      note: `Wareneingang ${purchaseNumber(order.number)}`,
      userId: input.userId ?? null,
    });
    await tx
      .update(purchaseOrderLines)
      .set({ received: line.received + entry.quantity })
      .where(eq(purchaseOrderLines.id, line.id));
    line.received += entry.quantity;
  }
  const complete = lines.every((l) => l.received >= l.quantity);
  const status: PurchaseStatus = complete ? "done" : "partial";
  await tx
    .update(purchaseOrders)
    .set({
      status,
      warehouseId,
      closedAt: complete ? now : null,
      updatedAt: now,
    })
    .where(eq(purchaseOrders.id, id));
  return status;
}

/** Varianten mit Chargenpflicht (M2) */
export async function trackedVariants(tx: Tx, variantIds: string[]): Promise<Set<string>> {
  if (variantIds.length === 0) return new Set();
  const rows = await tx
    .select({ id: variants.id })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(and(inArray(variants.id, variantIds), eq(products.batchTracked, true)));
  return new Set(rows.map((r) => r.id));
}

// ------------------------------------------------------------------ Bestellvorschlag

/** Offene Menge je Variante aus Entwürfen und offenen Bestellungen */
export async function onOrderByVariant(
  tx: Tx,
  variantIds?: string[],
): Promise<Map<string, number>> {
  if (variantIds && variantIds.length === 0) return new Map();
  const rows = await tx
    .select({
      variantId: purchaseOrderLines.variantId,
      open: sql<number>`sum(greatest(${purchaseOrderLines.quantity} - ${purchaseOrderLines.received}, 0))::int`,
    })
    .from(purchaseOrderLines)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, purchaseOrderLines.purchaseOrderId))
    .where(
      and(
        inArray(purchaseOrders.status, OPEN_STATUSES),
        variantIds ? inArray(purchaseOrderLines.variantId, variantIds) : undefined,
      ),
    )
    .groupBy(purchaseOrderLines.variantId);
  return new Map(
    rows.flatMap((r) => (r.variantId ? [[r.variantId, Number(r.open)] as const] : [])),
  );
}

/**
 * Wie viel nachbestellen: bis zum Zielbestand (sonst 2 × Mindestbestand, mindestens Mindestbestand
 * + 1), abzüglich Bestand und schon Bestelltem, mindestens die Mindestbestellmenge. 0 = nichts.
 */
export function reorderQuantity(input: {
  onHand: number;
  onOrder: number;
  minStock: number;
  targetStock: number | null;
  minQuantity: number;
}): number {
  const available = Math.max(0, input.onHand) + input.onOrder;
  if (available > input.minStock) return 0;
  const target = input.targetStock ?? Math.max(input.minStock * 2, input.minStock + 1);
  const needed = Math.max(target - available, 1);
  return Math.max(needed, input.minQuantity);
}

export interface ReorderSuggestion {
  variantId: string;
  productId: string;
  title: string;
  sku: string;
  onHand: number;
  onOrder: number;
  minStock: number | null;
  targetStock: number | null;
  quantity: number;
  supplier: { id: string; name: string } | null;
  supplierSku: string;
  purchasePrice: number | null;
  /** Verkauft in `windowDays` Tagen, ohne Abo-Lieferungen (K3) */
  sold: number;
  windowDays: number;
  /** Abo-Lieferungen bis zum Ende der Reichweite */
  subscriptionNeed: number;
  /** Lieferzeit des Lieferanten; null = unbekannt (gerechnet wie 0) */
  leadTimeDays: number | null;
  /** Bedarf bis zum Ende der Reichweite (Abverkauf und Abo) */
  demand: number;
  /** Saisonfaktor aus dem Vorjahr (K7); null = nicht angewendet */
  seasonFactor: number | null;
  /** Verkäufe im MHD-Angebot, nicht im Abverkauf (Sprint 7) */
  offerSold: number;
  /** Weniger als 28 Tage Verkaufsdaten: nur Mindestbestand und Abos (Sprint 7) */
  lowData: boolean;
  /** Haltbarkeit bei Lieferung; null = keine Charge mit MHD oder unbekannt */
  shelfLife: { days: number; source: "field" | "experience" } | null;
  /** Vor dem MHD verkaufbar; null = keine Obergrenze */
  cap: number | null;
  /** Mindestmenge liegt über der MHD-Obergrenze */
  overCap: boolean;
  /** Rechnung Schritt für Schritt */
  steps: string[];
}

/** Reichweite für den Bestellvorschlag (K3); ohne Einstellung 4 Wochen */
export async function getCoverageDays(tx: Tx): Promise<number> {
  const [row] = await tx.select().from(purchaseSettings);
  return row?.coverageDays ?? DEFAULT_COVERAGE_DAYS;
}

/** Einstellungen des Bestellvorschlags: Reichweite (K3) und Saison aus dem Vorjahr (K7) */
export async function getReorderSettings(
  tx: Tx,
): Promise<{ coverageDays: number; seasonal: boolean }> {
  const [row] = await tx.select().from(purchaseSettings);
  return {
    coverageDays: row?.coverageDays ?? DEFAULT_COVERAGE_DAYS,
    seasonal: row?.seasonal ?? true,
  };
}

export async function setSeasonal(tx: Tx, tenantId: string, seasonal: boolean): Promise<void> {
  await tx
    .insert(purchaseSettings)
    .values({ tenantId, seasonal })
    .onConflictDoUpdate({
      target: purchaseSettings.tenantId,
      set: { seasonal, updatedAt: new Date() },
    });
}

export async function setCoverageDays(tx: Tx, tenantId: string, days: number): Promise<void> {
  if (!(COVERAGE_CHOICES as readonly number[]).includes(days))
    throw new PurchaseError("Bitte eine Reichweite aus der Liste wählen.");
  await tx
    .insert(purchaseSettings)
    .values({ tenantId, coverageDays: days })
    .onConflictDoUpdate({
      target: purchaseSettings.tenantId,
      set: { coverageDays: days, updatedAt: new Date() },
    });
}

/**
 * Verkauft je Variante seit `since` ohne Abo-Positionen (sonst zählten sie doppelt, die kommen
 * aus der Abo-Prognose), abzüglich Stornos; dazu die erste Lagerbuchung (Alter des Artikels).
 */
export async function salesByVariant(tx: Tx, since: Date) {
  // Abo-Position (erste Bestellung und Folgelieferungen): kommt aus der Prognose. Inhalte von
  // Abo-Boxen und Sets sind eigene Varianten und zählen als Abverkauf – die Prognose kennt nur
  // die Box.
  const fromSubscription = sql`exists (select 1 from ${orderItems} oi where oi.order_id = ${stockMovements.orderId}
      and oi.variant_id = ${stockMovements.variantId} and oi.selling_plan_id is not null)`;
  // MHD-Angebot (Sprint 7): gebucht aus genau der Charge des Angebots – zählt nicht als Abverkauf,
  // sonst bestellte der Vorschlag die Ware nach, die gerade abverkauft werden soll
  const fromOffer = sql`(${stockMovements.batchId} is not null and exists (select 1 from ${orderItems} oi
      join batch_offers bo on bo.id = oi.batch_offer_id
      where oi.order_id = ${stockMovements.orderId} and oi.variant_id = ${stockMovements.variantId}
        and bo.batch_id = ${stockMovements.batchId}))`;
  // Fertigung: Verbrauch der Inhalte (abzüglich Zerlegtem) ist Bedarf wie ein Verkauf; die
  // Buchungen der Fertigware selbst zählen nicht
  const asComponent = sql`(${stockMovements.reason} = 'production' and not exists (select 1
      from productions p where p.id = ${stockMovements.productionId}
      and p.variant_id = ${stockMovements.variantId}))`;
  const inWindow = sql`(${stockMovements.reason} in ('sale', 'cancellation') or ${asComponent})
          and ${stockMovements.createdAt} >= ${since.toISOString()}::timestamptz
          and not ${fromSubscription}`;
  const rows = await tx
    .select({
      variantId: stockMovements.variantId,
      sold: sql<number>`coalesce(-sum(${stockMovements.quantity}) filter (
        where ${inWindow} and not ${fromOffer}), 0)::int`,
      offerSold: sql<number>`coalesce(-sum(${stockMovements.quantity}) filter (
        where ${inWindow} and ${fromOffer}), 0)::int`,
      lastSale: sql<Date | null>`max(${stockMovements.createdAt}) filter (
        where ${stockMovements.reason} = 'sale' and not ${fromSubscription} and not ${fromOffer})`,
      first: sql<Date | null>`min(${stockMovements.createdAt})`,
    })
    .from(stockMovements)
    .groupBy(stockMovements.variantId);
  return new Map(
    rows.map((r) => [
      r.variantId,
      {
        sold: Math.max(0, Number(r.sold)),
        offerSold: Math.max(0, Number(r.offerSold)),
        first: r.first ? new Date(r.first) : null,
        lastSale: r.lastSale ? new Date(r.lastSale) : null,
      },
    ]),
  );
}

/**
 * Haltbarkeit aus Erfahrung (Sprint 7): je Variante die Tage vom Anlegen der Charge (Wareneingang)
 * bis zum MHD, gemittelt über die letzten fünf Chargen mit MHD
 */
async function shelfLifeFromBatches(tx: Tx, variantIds: string[]) {
  const result = new Map<string, number>();
  if (variantIds.length === 0) return result;
  const rows = await tx.execute<{ variant_id: string; days: number }>(sql`
    select variant_id, days from (
      select ${stockBatches.variantId} as variant_id,
        (${stockBatches.bestBefore} - (${stockBatches.createdAt} at time zone 'Europe/Berlin')::date)::int as days,
        row_number() over (partition by ${stockBatches.variantId} order by ${stockBatches.createdAt} desc) as n
      from ${stockBatches}
      where ${stockBatches.bestBefore} is not null and ${inArray(stockBatches.variantId, variantIds)}
    ) b where n <= ${SHELF_LIFE_SAMPLES}`);
  const days = new Map<string, number[]>();
  for (const r of rows) {
    const list = days.get(r.variant_id) ?? [];
    list.push(Number(r.days));
    days.set(r.variant_id, list);
  }
  for (const [id, list] of days) {
    const avg = averageShelfLife(list);
    if (avg !== null) result.set(id, avg);
  }
  return result;
}

/**
 * Verkäufe vor einem Jahr je Variante und Tag (ohne Abo-Positionen, abzüglich Stornos) von
 * `from` bis `to` – für den Saisonfaktor (K7). Tag = Abstand zu `from` in ganzen Tagen.
 */
async function lastYearDaily(tx: Tx, variantIds: string[], from: Date, to: Date) {
  const result = new Map<string, Map<number, number>>();
  if (variantIds.length === 0) return result;
  const fromSubscription = sql`exists (select 1 from ${orderItems} oi where oi.order_id = ${stockMovements.orderId}
      and oi.variant_id = ${stockMovements.variantId} and oi.selling_plan_id is not null)`;
  const day = sql<number>`floor(extract(epoch from (${stockMovements.createdAt} - ${from.toISOString()}::timestamptz)) / 86400)::int`;
  const rows = await tx
    .select({
      variantId: stockMovements.variantId,
      day,
      sold: sql<number>`(-sum(${stockMovements.quantity}))::int`,
    })
    .from(stockMovements)
    .where(
      and(
        inArray(stockMovements.variantId, variantIds),
        inArray(stockMovements.reason, ["sale", "cancellation"]),
        sql`${stockMovements.createdAt} >= ${from.toISOString()}::timestamptz`,
        sql`${stockMovements.createdAt} < ${to.toISOString()}::timestamptz`,
        sql`not ${fromSubscription}`,
      ),
    )
    // Nach Spalte 1 und 2 – der Tag hängt an einem Parameter, den Postgres sonst nicht wiedererkennt
    .groupBy(sql`1`, sql`2`);
  for (const r of rows) {
    const days = result.get(r.variantId) ?? new Map<number, number>();
    days.set(Number(r.day), Number(r.sold));
    result.set(r.variantId, days);
  }
  return result;
}

/**
 * Bestellvorschlag (K1, seit K3 mit Abverkauf und Abo-Prognose): jede versendete Variante mit
 * Mindestbestand, Verkäufen in den letzten 90 Tagen oder Abo-Bedarf. Vorgeschlagen wird, sobald
 * Bestand plus Bestelltes nicht bis zum Eintreffen der Ware reicht (`reorderPlan`), mit dem
 * Hauptlieferanten (oder dem einzigen) und seiner Lieferzeit. Sets und Abo-Boxen haben keinen
 * eigenen Bestand – ihr Verkauf bucht schon die Inhalte.
 */
export async function reorderSuggestions(tx: Tx, now = new Date()): Promise<ReorderSuggestion[]> {
  const { coverageDays, seasonal } = await getReorderSettings(tx);
  const sales = await salesByVariant(tx, new Date(now.getTime() - SALES_WINDOW_DAYS * 86_400_000));
  // Abo-Lieferungen bis zur längsten denkbaren Lieferzeit plus Reichweite
  const [longest] = await tx
    .select({ days: sql<number | null>`max(${suppliers.leadTimeDays})` })
    .from(suppliers);
  const horizon = (longest?.days ?? 0) + coverageDays;
  const { needs } = await subscriptionNeeds(tx, new Date(now.getTime() + horizon * 86_400_000));
  const rows = await tx
    .select({
      variantId: variants.id,
      productId: products.id,
      productTitle: products.title,
      options: products.options,
      optionValues: variants.optionValues,
      sku: variants.sku,
      minStock: variants.minStock,
      targetStock: variants.targetStock,
      active: products.active,
      batchTracked: products.batchTracked,
      onHand: sql<number>`coalesce(${stockLevels.onHand}, 0)`,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(
      and(
        eq(products.isSet, false),
        // Vorproduziertes wird gefertigt; sein Verbrauch zählt bei den Inhalten (Fertigung)
        eq(products.assembled, false),
        sql`${products.box} is null`,
        eq(products.delivery, "ship"),
      ),
    )
    .orderBy(asc(products.title), asc(variants.position));
  const needed = new Set(needs.map((n) => n.variantId));
  const candidates = rows.filter(
    (r) =>
      r.minStock !== null ||
      needed.has(r.variantId) ||
      (r.active && (sales.get(r.variantId)?.sold ?? 0) > 0),
  );
  if (candidates.length === 0) return [];
  const ids = candidates.map((r) => r.variantId);
  const onOrder = await onOrderByVariant(tx, ids);
  const items = await tx
    .select({
      variantId: supplierItems.variantId,
      supplierId: suppliers.id,
      supplierName: suppliers.name,
      supplierSku: supplierItems.supplierSku,
      purchasePrice: supplierItems.purchasePrice,
      minQuantity: supplierItems.minQuantity,
      shelfLifeDays: supplierItems.shelfLifeDays,
      preferred: supplierItems.preferred,
      leadTimeDays: suppliers.leadTimeDays,
    })
    .from(supplierItems)
    .innerJoin(suppliers, eq(suppliers.id, supplierItems.supplierId))
    .where(and(inArray(supplierItems.variantId, ids), eq(suppliers.active, true)))
    .orderBy(desc(supplierItems.preferred), asc(suppliers.name));
  const itemOf = new Map<string, (typeof items)[number]>();
  for (const item of items) if (!itemOf.has(item.variantId)) itemOf.set(item.variantId, item);
  // Saison (K7): vor einem Jahr die 90 Tage davor und Lieferzeit + Reichweite danach
  const yearAgo = now.getTime() - YEAR_DAYS * 86_400_000;
  const baseStart = new Date(yearAgo - SALES_WINDOW_DAYS * 86_400_000);
  const seasonIds = seasonal
    ? candidates
        .filter((r) => {
          const first = sales.get(r.variantId)?.first;
          return r.active && first !== null && first !== undefined && first <= baseStart;
        })
        .map((r) => r.variantId)
    : [];
  const lastYear = await lastYearDaily(
    tx,
    seasonIds,
    baseStart,
    new Date(yearAgo + horizon * 86_400_000),
  );
  // MHD-Obergrenze (Sprint 7): nur Artikel mit Chargenpflicht; Feld am Lieferanten, sonst Erfahrung
  const experience = await shelfLifeFromBatches(
    tx,
    candidates.filter((r) => r.batchTracked).map((r) => r.variantId),
  );
  const result: ReorderSuggestion[] = [];
  for (const r of candidates) {
    const item = itemOf.get(r.variantId);
    const sale = sales.get(r.variantId);
    const sold = r.active ? (sale?.sold ?? 0) : 0;
    const offerSold = r.active ? (sale?.offerSold ?? 0) : 0;
    const windowDays = salesWindowDays(sale?.first ?? null, now);
    const lowData = r.active && lowSalesData(sale?.first ?? null, now);
    const fieldLife = r.batchTracked ? (item?.shelfLifeDays ?? null) : null;
    const pastLife = r.batchTracked ? (experience.get(r.variantId) ?? null) : null;
    const shelfLife =
      fieldLife !== null
        ? { days: fieldLife, source: "field" as const }
        : pastLife !== null
          ? { days: pastLife, source: "experience" as const }
          : null;
    const lead = item?.leadTimeDays ?? 0;
    const arrives = now.getTime() + lead * 86_400_000;
    const ends = arrives + coverageDays * 86_400_000;
    const expires = shelfLife ? arrives + shelfLife.days * 86_400_000 : arrives;
    let subscriptionLead = 0;
    let subscriptionTotal = 0;
    let subscriptionShelf = 0;
    for (const n of needs) {
      if (n.variantId !== r.variantId) continue;
      const at = n.date.getTime();
      if (at <= arrives) subscriptionLead += n.quantity;
      if (at <= ends) subscriptionTotal += n.quantity;
      if (at > arrives && at <= expires) subscriptionShelf += n.quantity;
    }
    let factor: number | null = null;
    const daily = lastYear.get(r.variantId);
    if (daily) {
      let base = 0;
      let upcoming = 0;
      for (const [d, n] of daily) {
        if (d < SALES_WINDOW_DAYS) base += n;
        else if (d < SALES_WINDOW_DAYS + lead + coverageDays) upcoming += n;
      }
      factor = seasonFactor({
        base,
        baseDays: SALES_WINDOW_DAYS,
        upcoming,
        upcomingDays: lead + coverageDays,
      });
    }
    const open = onOrder.get(r.variantId) ?? 0;
    const input = {
      onHand: Number(r.onHand),
      onOrder: open,
      minStock: r.minStock,
      targetStock: r.targetStock,
      minQuantity: item?.minQuantity ?? 1,
      sold,
      windowDays,
      leadTimeDays: item?.leadTimeDays ?? null,
      coverageDays,
      subscriptionLead,
      subscriptionTotal,
      seasonFactor: lowData ? null : factor,
      lowData,
      shelfLifeDays: shelfLife?.days ?? null,
      subscriptionShelf,
    };
    const plan = reorderPlan(input);
    if (plan.quantity === 0) continue;
    result.push({
      variantId: r.variantId,
      productId: r.productId,
      title: variantTitle(r.productTitle, r.optionValues, r.options),
      sku: r.sku,
      onHand: Number(r.onHand),
      onOrder: open,
      minStock: r.minStock,
      targetStock: r.targetStock,
      quantity: plan.quantity,
      supplier: item ? { id: item.supplierId, name: item.supplierName } : null,
      supplierSku: item?.supplierSku ?? "",
      purchasePrice: item?.purchasePrice ?? null,
      sold,
      windowDays,
      subscriptionNeed: subscriptionTotal,
      leadTimeDays: item?.leadTimeDays ?? null,
      demand: plan.demand,
      seasonFactor: input.seasonFactor,
      offerSold,
      lowData,
      shelfLife,
      cap: plan.cap,
      overCap: plan.overCap,
      steps: reorderSteps(
        { ...input, offerSold, shelfLifeSource: shelfLife?.source ?? null },
        plan,
      ),
    });
  }
  return result;
}
