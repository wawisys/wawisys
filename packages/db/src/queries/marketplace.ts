import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import type { MarketplaceOrder } from "../ebay.js";
import { includedTax, taxBreakdown } from "../order-rules.js";
import { open, seal, sealContext, type SecretKeys } from "../secret-box.js";
import {
  MARKETPLACE_CHANNELS,
  companyProfiles,
  customers,
  marketplaceConnections,
  marketplaceListings,
  orderItems,
  orders,
  productImages,
  shipmentItems,
  shipments,
  products,
  shops,
  stockLevels,
  tenants,
  variants,
  type ListingDetails,
  type ListingStatus,
  type MarketplaceChannel,
  type MarketplaceSettings,
  type ProductSafetyContact,
} from "../schema/index.js";
import { createCustomer } from "./customers.js";
import { cancelOrder, nextOrderNumber, noteOrderLimit, type Order } from "./orders.js";
import { saleActiveSql } from "./sales.js";
import { bookStock } from "./stock.js";
import { enqueueEvent } from "./webhooks.js";

/* Marktplätze (Phase N). Alle Funktionen erwarten withTenant, außer wo Executor steht. */

export { MARKETPLACE_CHANNELS };

export class MarketplaceError extends Error {}

export type {
  ListingDetails,
  ListingStatus,
  MarketplaceChannel,
  MarketplaceSettings,
  ProductSafetyContact,
};

export type MarketplaceConnection = typeof marketplaceConnections.$inferSelect;
export type MarketplaceListing = typeof marketplaceListings.$inferSelect;

const TOKEN_FIELD = "marketplace_connections.refresh_token_encrypted" as const;

export const CHANNEL_LABELS: Record<MarketplaceChannel | "shop", string> = {
  shop: "Shop",
  ebay: "eBay",
  amazon: "Amazon",
  otto: "OTTO",
};

/**
 * Kanäle ohne Kundenkonto in wawisys: Käuferdaten nur für die Bestellung (Amazons Datenschutzregeln
 * für Entwickler; OTTO nennt in der Rechnungsadresse nur eine Weiterleitungsadresse).
 */
const WITHOUT_CUSTOMER: MarketplaceChannel[] = ["amazon", "otto"];

/* ---------- Verbindung ---------- */

export async function getMarketplaceConnection(
  tx: Tx,
  channel: MarketplaceChannel,
): Promise<MarketplaceConnection | null> {
  const [row] = await tx
    .select()
    .from(marketplaceConnections)
    .where(eq(marketplaceConnections.channel, channel));
  return row ?? null;
}

/**
 * Verbindung speichern (nach der Zustimmung beim Marktplatz). Ein anderes Konto als bisher:
 * Die alten Angebote gehören zu dem anderen Konto – sie werden vergessen, nicht übertragen.
 */
export async function saveMarketplaceConnection(
  tx: Tx,
  tenantId: string,
  input: {
    channel: MarketplaceChannel;
    accountId: string;
    accountName: string;
    refreshToken: string;
    refreshTokenExpiresIn?: number | undefined;
  },
  keys: SecretKeys,
): Promise<void> {
  const previous = await getMarketplaceConnection(tx, input.channel);
  if (previous && previous.accountId !== input.accountId) {
    await tx.delete(marketplaceListings).where(eq(marketplaceListings.channel, input.channel));
  }
  const values = {
    accountId: input.accountId,
    accountName: input.accountName,
    refreshTokenEncrypted: seal(input.refreshToken, keys, sealContext(TOKEN_FIELD, tenantId)),
    refreshTokenExpiresAt: input.refreshTokenExpiresIn
      ? new Date(Date.now() + input.refreshTokenExpiresIn * 1000)
      : null,
    lastError: null,
    updatedAt: new Date(),
  };
  await tx
    .insert(marketplaceConnections)
    .values({ tenantId, channel: input.channel, ...values })
    .onConflictDoUpdate({
      target: [marketplaceConnections.tenantId, marketplaceConnections.channel],
      set:
        previous && previous.accountId !== input.accountId
          ? { ...values, settings: {}, ordersSyncedAt: null, connectedAt: new Date() }
          : values,
    });
}

export function openRefreshToken(connection: MarketplaceConnection, keys: SecretKeys): string {
  return open(
    connection.refreshTokenEncrypted,
    keys,
    sealContext(TOKEN_FIELD, connection.tenantId),
  );
}

export async function updateMarketplaceSettings(
  tx: Tx,
  channel: MarketplaceChannel,
  patch: MarketplaceSettings,
): Promise<boolean> {
  const current = await getMarketplaceConnection(tx, channel);
  if (!current) return false;
  await tx
    .update(marketplaceConnections)
    .set({ settings: { ...current.settings, ...patch }, updatedAt: new Date() })
    .where(eq(marketplaceConnections.channel, channel));
  return true;
}

/** Trennen: Verbindung löschen. Angebote bleiben als Verlauf, der Abgleich ruht. */
export async function disconnectMarketplace(tx: Tx, channel: MarketplaceChannel): Promise<void> {
  await tx.delete(marketplaceConnections).where(eq(marketplaceConnections.channel, channel));
}

/** Ergebnis eines Abgleichs festhalten; `error` null = alles gut */
export async function recordMarketplaceSync(
  tx: Tx,
  channel: MarketplaceChannel,
  result: { error: string | null; ordersSyncedAt?: Date },
): Promise<void> {
  await tx
    .update(marketplaceConnections)
    .set({
      lastSyncAt: new Date(),
      lastError: result.error,
      ...(result.ordersSyncedAt ? { ordersSyncedAt: result.ordersSyncedAt } : {}),
    })
    .where(eq(marketplaceConnections.channel, channel));
}

/** Firmen mit einer Verbindung (SECURITY DEFINER, Migration 0110) */
export async function marketplaceTenants(
  db: Executor,
  channel: MarketplaceChannel,
): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(sql`select marketplace_tenants(${channel}) as id`);
  return rows.map((r) => r.id);
}

/**
 * Ein Konto beim Marktplatz wurde geschlossen (Benachrichtigung): Verbindung des Verkäufers und
 * Mitgliedsname als Käufer entfernen – über alle Firmen (SECURITY DEFINER, Migration 0110).
 */
export async function marketplaceAccountDeleted(
  db: Executor,
  channel: MarketplaceChannel,
  account: { userId: string; username: string },
): Promise<number> {
  const [row] = await db.execute<{ n: number }>(
    sql`select marketplace_account_deleted(${channel}, ${account.userId}, ${account.username}) as n`,
  );
  return Number(row?.n ?? 0);
}

/** Shop (für Bild-Adressen) und Firmenadresse (Versandort beim Marktplatz) */
export async function marketplaceContext(tx: Tx): Promise<{
  shopSlug: string | null;
  company: {
    name: string;
    street: string;
    postalCode: string;
    city: string;
    country: string;
    phone: string;
  };
}> {
  const [shop] = await tx
    .select({ slug: shops.slug })
    .from(shops)
    .orderBy(asc(shops.createdAt))
    .limit(1);
  const [profile] = await tx.select().from(companyProfiles).limit(1);
  return {
    shopSlug: shop?.slug ?? null,
    company: {
      name: profile?.legalName ?? "",
      street: profile?.street ?? "",
      postalCode: profile?.postalCode ?? "",
      city: profile?.city ?? "",
      country: profile?.country ?? "DE",
      phone: profile?.phone ?? "",
    },
  };
}

/* ---------- Angebote ---------- */

/**
 * Preis auf dem Marktplatz: eigener Preis des Angebots, sonst der Shop-Preis. Ist „Befristete
 * Rabatte übertragen“ an der Verbindung an und läuft ein Rabatt (M19/M20), gilt ohne eigenen Preis
 * der Rabattpreis aus dem Shop; ein eigener Preis sinkt um denselben Prozentsatz. Erwartet
 * marketplace_listings und variants in der Abfrage.
 */
function channelPriceSql(): SQL<number> {
  const normal = sql`coalesce(${marketplaceListings.price}, ${variants.priceGross})`;
  return sql<number>`coalesce((
    select least(${normal}, case when ${marketplaceListings.price} is null then sp.price
      else greatest(1, floor(${marketplaceListings.price} * (100 - s.percent) / 100.0)::int) end)
    from product_sale_prices sp
    join product_sales s on s.id = sp.sale_id
    join marketplace_connections mc on mc.tenant_id = s.tenant_id
      and mc.channel = ${marketplaceListings.channel} and mc.settings->>'sales' = 'true'
    where sp.variant_id = ${variants.id} and ${saleActiveSql("s")} limit 1), ${normal})`;
}

export interface ListingRow extends MarketplaceListing {
  sku: string;
  productId: string;
  productTitle: string;
  label: string;
  shopPrice: number;
  /** Preis, der für den Marktplatz gerade gilt (eigener Preis, Shop-Preis oder Rabatt) */
  channelPrice: number;
  onHand: number;
}

const variantLabel = (values: Record<string, string>) =>
  Object.values(values).filter(Boolean).join(" / ");

/** Angebote eines Kanals, auf Wunsch nur eines Artikels */
export async function listListings(
  tx: Tx,
  channel: MarketplaceChannel,
  options: { productId?: string } = {},
): Promise<ListingRow[]> {
  const rows = await tx
    .select({
      listing: marketplaceListings,
      sku: variants.sku,
      productId: variants.productId,
      productTitle: products.title,
      optionValues: variants.optionValues,
      shopPrice: variants.priceGross,
      channelPrice: channelPriceSql(),
      onHand: sql<number>`coalesce(${stockLevels.onHand}, 0)`,
    })
    .from(marketplaceListings)
    .innerJoin(variants, eq(variants.id, marketplaceListings.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(
      and(
        eq(marketplaceListings.channel, channel),
        options.productId ? eq(variants.productId, options.productId) : undefined,
      ),
    )
    .orderBy(asc(products.title), asc(variants.position));
  return rows.map((r) => ({
    ...r.listing,
    sku: r.sku,
    productId: r.productId,
    productTitle: r.productTitle,
    label: variantLabel(r.optionValues),
    shopPrice: r.shopPrice,
    channelPrice: Number(r.channelPrice),
    onHand: Number(r.onHand),
  }));
}

export async function getListing(
  tx: Tx,
  channel: MarketplaceChannel,
  variantId: string,
): Promise<MarketplaceListing | null> {
  const [row] = await tx
    .select()
    .from(marketplaceListings)
    .where(
      and(eq(marketplaceListings.channel, channel), eq(marketplaceListings.variantId, variantId)),
    );
  return row ?? null;
}

/** Entwurf anlegen oder ändern (Kategorie, Preis, Merkmale) – übertragen wird erst beim Einstellen */
export async function saveListingDraft(
  tx: Tx,
  tenantId: string,
  input: {
    channel: MarketplaceChannel;
    variantId: string;
    categoryId: string;
    categoryName: string;
    price: number | null;
    aspects: Record<string, string[]>;
    details?: ListingDetails;
  },
): Promise<MarketplaceListing> {
  const [variant] = await tx
    .select({ id: variants.id })
    .from(variants)
    .where(eq(variants.id, input.variantId));
  if (!variant) throw new MarketplaceError("Variante nicht gefunden.");
  const values = {
    categoryId: input.categoryId,
    categoryName: input.categoryName,
    price: input.price,
    aspects: input.aspects,
    ...(input.details ? { details: input.details } : {}),
    updatedAt: new Date(),
  };
  const [row] = await tx
    .insert(marketplaceListings)
    .values({ tenantId, channel: input.channel, variantId: input.variantId, ...values })
    .onConflictDoUpdate({
      target: [
        marketplaceListings.tenantId,
        marketplaceListings.channel,
        marketplaceListings.variantId,
      ],
      set: values,
    })
    .returning();
  return row!;
}

/** Nach dem Einstellen bzw. einem Fehler dabei */
export async function setListingResult(
  tx: Tx,
  id: string,
  result:
    | { status: "active"; offerId: string; listingId: string; quantity: number; price: number }
    | { status: "error"; error: string; offerId?: string | null }
    | { status: "ended" },
): Promise<void> {
  const now = new Date();
  const set =
    result.status === "active"
      ? {
          status: "active" as ListingStatus,
          offerId: result.offerId,
          listingId: result.listingId,
          pushedQuantity: result.quantity,
          pushedPrice: result.price,
          pushedAt: now,
          error: null,
        }
      : result.status === "error"
        ? {
            status: "error" as ListingStatus,
            error: result.error.slice(0, 1000),
            ...(result.offerId ? { offerId: result.offerId } : {}),
          }
        : { status: "ended" as ListingStatus, pushedQuantity: 0, pushedAt: now, error: null };
  await tx
    .update(marketplaceListings)
    .set({ ...set, updatedAt: now })
    .where(eq(marketplaceListings.id, id));
}

/**
 * OTTO hat das Produkt angenommen: aktiv, Preis gilt als übertragen. Der Bestand folgt beim
 * nächsten Abgleich (pushedQuantity leer).
 */
export async function markListingAccepted(
  tx: Tx,
  id: string,
  values: { offerId: string; listingId: string; price: number },
): Promise<void> {
  const now = new Date();
  await tx
    .update(marketplaceListings)
    .set({
      status: "active",
      offerId: values.offerId,
      listingId: values.listingId,
      pushedPrice: values.price,
      pushedQuantity: null,
      pushedAt: now,
      error: null,
      details: sql`${marketplaceListings.details} - 'taskId' - 'taskPrice'`,
      updatedAt: now,
    })
    .where(eq(marketplaceListings.id, id));
}

/** Angaben am Angebot ergänzen (OTTO: laufende Übertragung) */
export async function updateListingDetails(
  tx: Tx,
  id: string,
  patch: Partial<ListingDetails>,
): Promise<void> {
  await tx
    .update(marketplaceListings)
    .set({
      details: sql`${marketplaceListings.details} || ${JSON.stringify(patch)}::jsonb`,
      updatedAt: new Date(),
    })
    .where(eq(marketplaceListings.id, id));
}

/** OTTO: Angebote mit laufender Übertragung (Products V5 prüft asynchron) */
export async function listingsWithTask(
  tx: Tx,
  channel: MarketplaceChannel,
): Promise<
  { id: string; sku: string; taskId: string; taskPrice: number | null; variantId: string }[]
> {
  const rows = await tx
    .select({
      id: marketplaceListings.id,
      sku: variants.sku,
      variantId: marketplaceListings.variantId,
      taskId: sql<string>`${marketplaceListings.details}->>'taskId'`,
      taskPrice: sql<number | null>`(${marketplaceListings.details}->>'taskPrice')::int`,
    })
    .from(marketplaceListings)
    .innerJoin(variants, eq(variants.id, marketplaceListings.variantId))
    .where(
      and(
        eq(marketplaceListings.channel, channel),
        sql`${marketplaceListings.details}->>'taskId' is not null`,
      ),
    );
  return rows;
}

export async function deleteListing(tx: Tx, id: string): Promise<void> {
  await tx.delete(marketplaceListings).where(eq(marketplaceListings.id, id));
}

/** Was ein Angebot aus dem Artikel braucht: Texte, Bilder, Bestand, Preis */
export interface ListingSource {
  variantId: string;
  productId: string;
  productSlug: string;
  /** Optionen der Variante, z. B. { Farbe: "Rot" } */
  optionValues: Record<string, string>;
  taxRate: number;
  sku: string;
  ean: string | null;
  title: string;
  description: string;
  /** Preis für den Marktplatz (eigener Preis, Shop-Preis oder Rabatt) */
  price: number;
  onHand: number;
  weight: number | null;
  /** Bilder der Variante zuerst, dann die des Artikels */
  images: { basePath: string; widths: number[] }[];
  /** Titel des Artikels ohne Variante (Variantengruppen bei eBay) */
  productTitle: string;
  /** So viele der Bilder gehören nur zu dieser Variante (die ersten in `images`) */
  variantImages: number;
}

export async function listingSource(
  tx: Tx,
  channel: MarketplaceChannel,
  variantId: string,
): Promise<ListingSource | null> {
  const [row] = await tx
    .select({
      variantId: variants.id,
      productId: variants.productId,
      productSlug: products.slug,
      taxRate: variants.taxRate,
      sku: variants.sku,
      ean: variants.ean,
      optionValues: variants.optionValues,
      price: channelPriceSql(),
      weight: variants.weight,
      title: products.title,
      description: products.description,
      onHand: sql<number>`coalesce(${stockLevels.onHand}, 0)`,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .leftJoin(
      marketplaceListings,
      and(eq(marketplaceListings.variantId, variants.id), eq(marketplaceListings.channel, channel)),
    )
    .where(eq(variants.id, variantId));
  if (!row) return null;
  const images = await tx
    .select({
      basePath: productImages.basePath,
      widths: productImages.widths,
      variantId: productImages.variantId,
    })
    .from(productImages)
    .where(eq(productImages.productId, row.productId))
    .orderBy(asc(productImages.position));
  const label = variantLabel(row.optionValues);
  return {
    variantId: row.variantId,
    productId: row.productId,
    productSlug: row.productSlug,
    optionValues: row.optionValues,
    taxRate: row.taxRate,
    sku: row.sku,
    ean: row.ean,
    title: label ? `${row.title} – ${label}` : row.title,
    description: row.description,
    price: Number(row.price),
    onHand: Number(row.onHand),
    weight: row.weight,
    images: [
      ...images.filter((i) => i.variantId === variantId),
      ...images.filter((i) => i.variantId === null),
    ].map(({ basePath, widths }) => ({ basePath, widths })),
    productTitle: row.title,
    variantImages: images.filter((i) => i.variantId === variantId).length,
  };
}

export interface ListingPush {
  id: string;
  sku: string;
  offerId: string;
  quantity: number;
  price: number;
  /** Zuletzt übertragener Preis – OTTO bekommt Preis und Bestand getrennt */
  pushedPrice: number | null;
}

/**
 * Aktive Angebote, deren Bestand oder Preis sich seit der letzten Übertragung geändert hat –
 * der Abgleich schickt nur diese. Bestand = verkaufbarer Bestand wie im Shop (stock_levels).
 */
export async function listingsToPush(
  tx: Tx,
  channel: MarketplaceChannel,
  limit = 500,
): Promise<ListingPush[]> {
  const quantity = sql<number>`coalesce(${stockLevels.onHand}, 0)`;
  const price = channelPriceSql();
  const rows = await tx
    .select({
      id: marketplaceListings.id,
      sku: variants.sku,
      offerId: marketplaceListings.offerId,
      quantity,
      price,
      pushedPrice: marketplaceListings.pushedPrice,
    })
    .from(marketplaceListings)
    .innerJoin(variants, eq(variants.id, marketplaceListings.variantId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(
      and(
        eq(marketplaceListings.channel, channel),
        eq(marketplaceListings.status, "active"),
        isNotNull(marketplaceListings.offerId),
        sql`(${marketplaceListings.pushedQuantity} is distinct from ${quantity} or ${marketplaceListings.pushedPrice} is distinct from ${price})`,
      ),
    )
    .orderBy(asc(marketplaceListings.pushedAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    sku: r.sku,
    offerId: r.offerId!,
    quantity: Number(r.quantity),
    price: Number(r.price),
    pushedPrice: r.pushedPrice,
  }));
}

export async function markListingPushed(
  tx: Tx,
  id: string,
  result: { quantity: number; price: number } | { error: string },
): Promise<void> {
  const now = new Date();
  await tx
    .update(marketplaceListings)
    .set(
      "error" in result
        ? { error: result.error.slice(0, 1000), updatedAt: now }
        : {
            pushedQuantity: result.quantity,
            pushedPrice: result.price,
            pushedAt: now,
            error: null,
            updatedAt: now,
          },
    )
    .where(eq(marketplaceListings.id, id));
}

/* ---------- Bestellungen ---------- */

export type ImportResult =
  { status: "created"; order: Order; shortages: string[] } | { status: "exists"; orderId: string };

/**
 * Bestellung eines Marktplatzes anlegen – bezahlt (der Marktplatz hat das Geld eingezogen),
 * mit Positionen, Steuer und Bestandsbuchung. Schon da (gleiche Nummer beim Marktplatz): nichts.
 * Reicht der Bestand nicht (zeitgleich im Shop verkauft), geht nur ab, was da ist – die
 * Bestellung kommt trotzdem, mit Hinweis, denn verkauft ist verkauft.
 * Keine Bestellbestätigung: die schickt der Marktplatz. Rechnung und Versandmail wie im Shop.
 */
export async function importMarketplaceOrder(
  tx: Tx,
  tenantId: string,
  channel: MarketplaceChannel,
  input: MarketplaceOrder,
): Promise<ImportResult> {
  const [existing] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.channel, channel), eq(orders.channelOrderId, input.orderId)));
  if (existing) return { status: "exists", orderId: existing.id };
  if (input.lines.length === 0) throw new MarketplaceError("Die Bestellung hat keine Positionen.");

  const [shop] = await tx
    .select({ id: shops.id })
    .from(shops)
    .orderBy(asc(shops.createdAt))
    .limit(1);
  if (!shop) throw new MarketplaceError("Die Firma hat keinen Shop.");
  const [tenant] = await tx
    .select({ taxMode: tenants.taxMode })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const smallBusiness = tenant?.taxMode === "small_business";
  const rate = (r: number) => (smallBusiness ? 0 : r);

  const skus = [...new Set(input.lines.map((l) => l.sku).filter(Boolean))];
  const found =
    skus.length > 0
      ? await tx
          .select({
            id: variants.id,
            sku: variants.sku,
            taxRate: variants.taxRate,
            optionValues: variants.optionValues,
          })
          .from(variants)
          .where(inArray(variants.sku, skus))
      : [];
  const bySku = new Map(found.map((v) => [v.sku, v]));

  const number = await nextOrderNumber(tx, tenantId);
  const email = input.email.toLowerCase();
  let customerId: string | null = null;
  // Amazon und OTTO: Käuferdaten nur für diese Bestellung – kein Kundenkonto in wawisys
  if (email && !WITHOUT_CUSTOMER.includes(channel)) {
    const [known] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.email, email));
    const nameParts = input.billingAddress.name.trim().split(/\s+/);
    customerId =
      known?.id ??
      (
        await createCustomer(tx, tenantId, {
          email,
          firstName: nameParts.length > 1 ? nameParts.slice(0, -1).join(" ") : "",
          lastName: nameParts.at(-1) ?? "",
          company: input.billingAddress.company ?? null,
          phone: input.phone,
          billingAddress: input.billingAddress,
          shippingAddress: null,
          note: "",
        })
      ).id;
  }

  const lines = input.lines.map((l) => {
    const variant = bySku.get(l.sku);
    const taxRate = rate(variant?.taxRate ?? 19);
    return {
      variant,
      line: l,
      taxRate,
      taxAmount: includedTax(l.lineTotal, taxRate),
      unitPrice: Math.round(l.lineTotal / Math.max(1, l.quantity)),
    };
  });
  const subtotal = lines.reduce((sum, l) => sum + l.line.lineTotal, 0);
  const notes = [
    `${CHANNEL_LABELS[channel]}-Bestellung ${input.orderId}`,
    input.buyer ? `Käufer: ${input.buyer}` : "",
    input.note ? `Nachricht: ${input.note}` : "",
  ].filter(Boolean);
  const unknown = lines.filter((l) => !l.variant).map((l) => l.line.sku || l.line.title);
  if (unknown.length > 0)
    notes.push(`Ohne passende Variante in wawisys (kein Bestand gebucht): ${unknown.join(", ")}`);

  const now = new Date();
  const [order] = await tx
    .insert(orders)
    .values({
      tenantId,
      shopId: shop.id,
      number,
      status: "paid",
      customerId,
      email,
      phone: input.phone,
      billingAddress: input.billingAddress,
      shippingAddress: input.shippingAddress,
      subtotal,
      shippingCost: input.shippingCost,
      total: subtotal + input.shippingCost,
      taxes: smallBusiness
        ? {}
        : taxBreakdown(
            lines.map((l) => ({ lineTotal: l.line.lineTotal, taxRate: l.taxRate })),
            input.shippingCost,
          ),
      smallBusiness,
      paymentProvider: channel,
      paymentStatus: "paid",
      paidAt: now,
      note: notes.join("\n"),
      ships: true,
      statusToken: randomBytes(24).toString("base64url"),
      channel,
      channelOrderId: input.orderId,
      channelBuyer: input.buyer || null,
      createdAt: input.createdAt,
    })
    .returning();

  await tx.insert(orderItems).values(
    lines.map((l) => ({
      tenantId,
      orderId: order!.id,
      variantId: l.variant?.id ?? null,
      sku: l.line.sku,
      title: l.line.title,
      label: l.variant ? variantLabel(l.variant.optionValues) : "",
      quantity: l.line.quantity,
      unitPrice: l.unitPrice,
      taxRate: l.taxRate,
      taxAmount: l.taxAmount,
      lineTotal: l.line.lineTotal,
      discount: 0,
      channelLineId: l.line.lineItemId || null,
    })),
  );

  const shortages: string[] = [];
  for (const l of lines) {
    if (!l.variant) continue;
    const [level] = await tx
      .select({ onHand: stockLevels.onHand })
      .from(stockLevels)
      .where(eq(stockLevels.variantId, l.variant.id));
    // Verkauft der Shop zeitgleich, scheitert bookStock – der nächste Abgleich versucht es erneut
    const take = Math.min(l.line.quantity, level?.onHand ?? 0);
    if (take < l.line.quantity) shortages.push(`${l.line.sku}: ${l.line.quantity - take} fehlen`);
    if (take <= 0) continue;
    await bookStock(tx, tenantId, {
      variantId: l.variant.id,
      quantity: -take,
      reason: "sale",
      orderId: order!.id,
      note: `Bestellung ${number} (${CHANNEL_LABELS[channel]})`,
    });
  }
  if (shortages.length > 0) {
    await tx
      .update(orders)
      .set({
        note: `${order!.note}\nBestand reichte nicht – bitte prüfen: ${shortages.join(", ")}`,
      })
      .where(eq(orders.id, order!.id));
  }

  await enqueueEvent(tx, tenantId, "order.created", {
    order_id: order!.id,
    number,
    total: order!.total,
    discount: 0,
    discount_code: null,
    test: false,
    channel,
  });
  await noteOrderLimit(tx, tenantId);
  return { status: "created", order: order!, shortages };
}

/**
 * Beim Marktplatz storniert: noch nicht versendet → in wawisys stornieren (Bestand zurück).
 * Die Erstattung macht der Marktplatz. Schon versendet: bleibt, der Händler klärt es dort.
 */
export async function cancelMarketplaceOrder(
  tx: Tx,
  tenantId: string,
  channel: MarketplaceChannel,
  channelOrderId: string,
): Promise<boolean> {
  const [order] = await tx
    .select({ id: orders.id, status: orders.status })
    .from(orders)
    .where(and(eq(orders.channel, channel), eq(orders.channelOrderId, channelOrderId)));
  if (!order || order.status !== "paid") return false;
  return cancelOrder(tx, tenantId, order.id);
}

export interface ShipmentToReport {
  orderId: string;
  number: number;
  channelOrderId: string;
  carrier: string | null;
  trackingNumber: string | null;
  /** Retouren-Sendungsnummer (OTTO) */
  returnCarrier: string | null;
  returnTrackingNumber: string | null;
  shippedAt: Date;
  /** Teilsendung (L3): ihre ID und Nummer; null = die ganze Bestellung auf einmal */
  shipmentId: string | null;
  shipmentNumber: number | null;
  /** Positionen der Teilsendung; null = alle Positionen der Bestellung */
  items: { lineItemId: string | null; sku: string; quantity: number }[] | null;
}

/**
 * Was der Marktplatz noch nicht als versendet kennt: versendete Bestellungen ohne Teilsendungen
 * im Ganzen, sonst jede Sendung einzeln (L3) – auch die letzte, die den Rest enthält.
 */
export async function shipmentsToReport(
  tx: Tx,
  channel: MarketplaceChannel,
  limit = 50,
): Promise<ShipmentToReport[]> {
  const whole = await tx
    .select({
      orderId: orders.id,
      number: orders.number,
      channelOrderId: orders.channelOrderId,
      carrier: orders.carrier,
      trackingNumber: orders.trackingNumber,
      returnCarrier: orders.returnCarrier,
      returnTrackingNumber: orders.returnTrackingNumber,
      shippedAt: orders.shippedAt,
    })
    .from(orders)
    .where(
      and(
        eq(orders.channel, channel),
        eq(orders.status, "shipped"),
        isNull(orders.channelReportedAt),
        isNull(orders.partiallyShippedAt),
        isNotNull(orders.channelOrderId),
      ),
    )
    .orderBy(asc(orders.shippedAt))
    .limit(limit);
  const parts = await tx
    .select({
      orderId: orders.id,
      number: orders.number,
      channelOrderId: orders.channelOrderId,
      shipmentId: shipments.id,
      shipmentNumber: shipments.number,
      carrier: shipments.carrier,
      trackingNumber: shipments.trackingNumber,
      returnCarrier: shipments.returnCarrier,
      returnTrackingNumber: shipments.returnTrackingNumber,
      shippedAt: shipments.createdAt,
    })
    .from(shipments)
    .innerJoin(orders, eq(orders.id, shipments.orderId))
    .where(
      and(
        eq(orders.channel, channel),
        isNull(shipments.channelReportedAt),
        isNotNull(orders.channelOrderId),
        sql`${orders.status} in ('paid', 'shipped')`,
      ),
    )
    .orderBy(asc(shipments.createdAt))
    .limit(limit);
  const items = parts.length
    ? await tx
        .select({
          shipmentId: shipmentItems.shipmentId,
          lineItemId: orderItems.channelLineId,
          sku: orderItems.sku,
          quantity: shipmentItems.quantity,
        })
        .from(shipmentItems)
        .innerJoin(orderItems, eq(orderItems.id, shipmentItems.orderItemId))
        .where(
          inArray(
            shipmentItems.shipmentId,
            parts.map((p) => p.shipmentId),
          ),
        )
    : [];
  return [
    ...whole.map((r) => ({
      orderId: r.orderId,
      number: r.number,
      channelOrderId: r.channelOrderId!,
      carrier: r.carrier,
      trackingNumber: r.trackingNumber,
      returnCarrier: r.returnCarrier,
      returnTrackingNumber: r.returnTrackingNumber,
      shippedAt: r.shippedAt ?? new Date(),
      shipmentId: null,
      shipmentNumber: null,
      items: null,
    })),
    ...parts.map((r) => ({
      orderId: r.orderId,
      number: r.number,
      channelOrderId: r.channelOrderId!,
      carrier: r.carrier,
      trackingNumber: r.trackingNumber,
      returnCarrier: r.returnCarrier,
      returnTrackingNumber: r.returnTrackingNumber,
      shippedAt: r.shippedAt,
      shipmentId: r.shipmentId,
      shipmentNumber: r.shipmentNumber,
      items: items
        .filter((i) => i.shipmentId === r.shipmentId)
        .map(({ shipmentId: _, ...rest }) => rest),
    })),
  ]
    .sort((a, b) => a.shippedAt.getTime() - b.shippedAt.getTime())
    .slice(0, limit);
}

/** „1042“ bzw. „1042, Teillieferung 2“ – für Fehlermeldungen im Abgleich */
export function shipmentName(s: Pick<ShipmentToReport, "number" | "shipmentNumber">): string {
  return s.shipmentNumber ? `${s.number}, Teillieferung ${s.shipmentNumber}` : String(s.number);
}

/**
 * Positionen einer Teilsendung → Positionen beim Marktplatz. Bekannt ist die Positions-ID seit L3;
 * ältere Bestellungen über die Artikelnummer. Was sich nicht zuordnen lässt, ist ein Fehler.
 */
export function marketplaceLines(
  items: { lineItemId: string | null; sku: string; quantity: number }[],
  lines: { id: string; sku: string }[],
): { id: string; quantity: number }[] {
  const result = new Map<string, number>();
  for (const item of items) {
    const id = item.lineItemId ?? lines.find((l) => l.sku === item.sku)?.id;
    if (!id)
      throw new MarketplaceError(`Position ${item.sku} fehlt in der Bestellung beim Marktplatz.`);
    result.set(id, (result.get(id) ?? 0) + item.quantity);
  }
  return [...result].map(([id, quantity]) => ({ id, quantity }));
}

/**
 * Versand gemeldet – oder nicht meldbar, dann mit Hinweis in der Notiz der Bestellung. Mit
 * `shipmentId` nur diese Sendung; war es die letzte, gilt die ganze Bestellung als gemeldet.
 */
export async function markShipmentReported(
  tx: Tx,
  orderId: string,
  note?: string,
  shipmentId?: string | null,
): Promise<void> {
  const now = new Date();
  if (shipmentId) {
    const [row] = await tx
      .update(shipments)
      .set({ channelReportedAt: now })
      .where(and(eq(shipments.id, shipmentId), eq(shipments.orderId, orderId)))
      .returning({ final: shipments.final });
    if (!row?.final) {
      if (note)
        await tx
          .update(orders)
          .set({ note: sql`trim(both e'\n' from ${orders.note} || e'\n' || ${note})` })
          .where(eq(orders.id, orderId));
      return;
    }
  }
  await tx
    .update(orders)
    .set({
      channelReportedAt: now,
      ...(note ? { note: sql`trim(both e'\n' from ${orders.note} || e'\n' || ${note})` } : {}),
    })
    .where(eq(orders.id, orderId));
}

/**
 * Retouren-Sendungsnummer festhalten (OTTO verlangt sie beim Versand). Ohne `shipmentId` für die
 * ganze Bestellung und ihre letzte Sendung, sonst für diese Sendung (bei der letzten auch an der
 * Bestellung). Leere Nummer löscht.
 */
export async function setReturnTracking(
  tx: Tx,
  orderId: string,
  shipmentId: string | null,
  values: { returnCarrier: string | null; returnTrackingNumber: string | null },
): Promise<void> {
  const set = values.returnTrackingNumber
    ? values
    : { returnCarrier: null, returnTrackingNumber: null };
  if (shipmentId) {
    const [row] = await tx
      .update(shipments)
      .set(set)
      .where(and(eq(shipments.id, shipmentId), eq(shipments.orderId, orderId)))
      .returning({ final: shipments.final });
    if (!row?.final) return;
  } else {
    await tx
      .update(shipments)
      .set(set)
      .where(and(eq(shipments.orderId, orderId), eq(shipments.final, true)));
  }
  await tx.update(orders).set(set).where(eq(orders.id, orderId));
}
