import { saleActiveSql } from "./sales.js";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { productReviewStats } from "./review-api.js";
import { getReviewSettings } from "./reviews.js";
import type { Tx } from "../client.js";
import { primaryDomain } from "./domains.js";
import {
  appInstallations,
  categories,
  chatgptAdsConversions,
  chatgptAdsSettings,
  jobs,
  orderItems,
  orders,
  productImages,
  products,
  shops,
  stockLevels,
  variants,
} from "../schema/index.js";
import { setStockSql } from "./sets.js";

/*
 * App „ChatGPT Ads“: Produktfeed für ChatGPT Ads und Conversions (Pixel + Conversions API).
 * Alle Funktionen erwarten withTenant. Die Feldlogik (Feed-Zeilen, Event) liegt in
 * packages/apps/src/chatgpt-ads – hier nur Lesen, Schreiben und die Hooks der Bestellungen.
 */

export const CHATGPT_ADS_APP_ID = "chatgpt-ads";
export const CHATGPT_ADS_JOB = "chatgpt_ads_conversion";

/** Bestellstatus, bei denen gesendet werden kann (Reihenfolge = Anzeige) */
export const ADS_SEND_ON = ["paid", "shipped", "new"] as const;
export type AdsSendOn = (typeof ADS_SEND_ON)[number];

export type ChatgptAdsSettings = typeof chatgptAdsSettings.$inferSelect;
export type ChatgptAdsConversion = typeof chatgptAdsConversions.$inferSelect;

export function newFeedToken(): string {
  // 32 Zeichen a–z0–9 (≈ 160 Bit); alte, kürzere Tokens gelten weiter, bis neu erzeugt
  return randomBytes(24)
    .toString("base64url")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "x");
}

async function installed(tx: Tx): Promise<boolean> {
  const [row] = await tx
    .select({ id: appInstallations.id })
    .from(appInstallations)
    .where(
      and(eq(appInstallations.appId, CHATGPT_ADS_APP_ID), isNull(appInstallations.uninstalledAt)),
    )
    .limit(1);
  return Boolean(row);
}

export async function getChatgptAdsSettings(tx: Tx): Promise<ChatgptAdsSettings | null> {
  const [row] = await tx.select().from(chatgptAdsSettings);
  return row ?? null;
}

/** Einstellungen lesen und beim ersten Aufruf mit Standardwerten und Feed-Token anlegen */
export async function ensureChatgptAdsSettings(
  tx: Tx,
  tenantId: string,
): Promise<ChatgptAdsSettings> {
  const existing = await getChatgptAdsSettings(tx);
  if (existing) return existing;
  await tx
    .insert(chatgptAdsSettings)
    .values({ tenantId, feedToken: newFeedToken() })
    .onConflictDoNothing();
  return (await getChatgptAdsSettings(tx))!;
}

export type ChatgptAdsUpdate = Partial<
  Omit<typeof chatgptAdsSettings.$inferInsert, "tenantId" | "updatedAt">
>;

export async function updateChatgptAdsSettings(
  tx: Tx,
  tenantId: string,
  values: ChatgptAdsUpdate,
  userId: string | null,
): Promise<void> {
  await ensureChatgptAdsSettings(tx, tenantId);
  await tx
    .update(chatgptAdsSettings)
    .set({ ...values, updatedAt: new Date(), updatedBy: userId })
    .where(eq(chatgptAdsSettings.tenantId, tenantId));
}

/** Für den Shop: nur mit installierter App, sonst null (kein Feed, kein Pixel, nichts erfassen) */
export async function activeChatgptAdsSettings(tx: Tx): Promise<ChatgptAdsSettings | null> {
  if (!(await installed(tx))) return null;
  return getChatgptAdsSettings(tx);
}

/** Werden Bestellungen dieser Firma serverseitig gesendet? Dann erfasst der Checkout sie. */
export function capturesConversions(s: ChatgptAdsSettings | null): s is ChatgptAdsSettings {
  return Boolean(s?.conversionsEnabled && s.serverEnabled && s.apiKeyEncrypted && s.pixelId);
}

export interface ConversionTouch {
  consent: boolean;
  oppref: string | null;
  obref: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  sourceUrl: string;
}

/**
 * Checkout: Bestellung für die Conversions API vormerken (Einwilligung, Klick-Referenz, IP).
 * Ohne Einwilligung bleiben Cookies und IP leer. Danach sofort prüfen, ob schon „neu“ zählt.
 */
export async function recordConversionTouch(
  tx: Tx,
  tenantId: string,
  orderId: string,
  touch: ConversionTouch,
): Promise<boolean> {
  if (!capturesConversions(await activeChatgptAdsSettings(tx))) return false;
  await tx
    .insert(chatgptAdsConversions)
    .values({
      tenantId,
      orderId,
      consent: touch.consent,
      oppref: touch.consent ? touch.oppref : null,
      obref: touch.consent ? touch.obref : null,
      ipAddress: touch.consent ? touch.ipAddress : null,
      userAgent: touch.consent ? touch.userAgent : null,
      sourceUrl: touch.sourceUrl,
    })
    .onConflictDoNothing();
  await noteAdsConversion(tx, tenantId, orderId, "new");
  return true;
}

/**
 * Hook bei jedem Statuswechsel einer Bestellung (neu, bezahlt, versendet). Passt der Status zu
 * „Senden bei“, wird genau einmal ein Job angelegt; ohne nötige Einwilligung wird übersprungen.
 */
export async function noteAdsConversion(
  tx: Tx,
  tenantId: string,
  orderId: string,
  status: AdsSendOn,
): Promise<void> {
  const [row] = await tx
    .select({ consent: chatgptAdsConversions.consent })
    .from(chatgptAdsConversions)
    .where(
      and(eq(chatgptAdsConversions.orderId, orderId), eq(chatgptAdsConversions.status, "waiting")),
    )
    .for("update");
  if (!row) return;
  const settings = await activeChatgptAdsSettings(tx);
  if (!capturesConversions(settings) || !settings.sendOn.includes(status)) return;
  const where = eq(chatgptAdsConversions.orderId, orderId);
  if (settings.consentRequired && !row.consent) {
    await tx
      .update(chatgptAdsConversions)
      .set({ status: "skipped", trigger: status, response: "Keine Einwilligung beim Checkout" })
      .where(where);
    return;
  }
  await tx
    .update(chatgptAdsConversions)
    .set({ status: "queued", trigger: status, validateOnly: settings.validateOnly })
    .where(where);
  await tx
    .insert(jobs)
    .values({ tenantId, type: CHATGPT_ADS_JOB, status: "queued", payload: { orderId } });
}

/** Nach dem Versuch: Ergebnis festhalten (failed mit Wiederholung bleibt queued) */
export async function finishConversion(
  tx: Tx,
  orderId: string,
  result: {
    status: "sent" | "failed" | "queued" | "skipped";
    httpStatus: number | null;
    response: string;
  },
): Promise<void> {
  await tx
    .update(chatgptAdsConversions)
    .set({
      status: result.status,
      httpStatus: result.httpStatus,
      response: result.response.slice(0, 1000),
      attempts: sql`${chatgptAdsConversions.attempts} + 1`,
      sentAt: result.status === "sent" ? new Date() : null,
    })
    .where(eq(chatgptAdsConversions.orderId, orderId));
}

export async function retryConversion(
  tx: Tx,
  tenantId: string,
  orderId: string,
  delaySeconds: number,
): Promise<void> {
  await tx.insert(jobs).values({
    tenantId,
    type: CHATGPT_ADS_JOB,
    status: "queued",
    payload: { orderId },
    runAfter: new Date(Date.now() + delaySeconds * 1000),
  });
}

/** Alles, was der Job für das Event braucht */
export async function getConversionContext(tx: Tx, orderId: string) {
  const [row] = await tx
    .select()
    .from(chatgptAdsConversions)
    .where(eq(chatgptAdsConversions.orderId, orderId));
  if (!row) return null;
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  if (!order) return null;
  const items = await tx
    .select({
      sku: orderItems.sku,
      title: orderItems.title,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
  return { conversion: row, order, items };
}

export interface ConversionLogEntry extends ChatgptAdsConversion {
  number: number;
  total: number;
  orderStatus: string;
}

export async function listConversions(
  tx: Tx,
  options: { limit?: number; open?: boolean } = {},
): Promise<ConversionLogEntry[]> {
  return tx
    .select({
      tenantId: chatgptAdsConversions.tenantId,
      orderId: chatgptAdsConversions.orderId,
      status: chatgptAdsConversions.status,
      consent: chatgptAdsConversions.consent,
      oppref: chatgptAdsConversions.oppref,
      obref: chatgptAdsConversions.obref,
      ipAddress: chatgptAdsConversions.ipAddress,
      userAgent: chatgptAdsConversions.userAgent,
      sourceUrl: chatgptAdsConversions.sourceUrl,
      trigger: chatgptAdsConversions.trigger,
      validateOnly: chatgptAdsConversions.validateOnly,
      attempts: chatgptAdsConversions.attempts,
      httpStatus: chatgptAdsConversions.httpStatus,
      response: chatgptAdsConversions.response,
      createdAt: chatgptAdsConversions.createdAt,
      sentAt: chatgptAdsConversions.sentAt,
      number: orders.number,
      total: orders.total,
      orderStatus: orders.status,
    })
    .from(chatgptAdsConversions)
    .innerJoin(orders, eq(orders.id, chatgptAdsConversions.orderId))
    .where(options.open ? inArray(chatgptAdsConversions.status, ["waiting", "queued"]) : undefined)
    .orderBy(desc(chatgptAdsConversions.createdAt))
    .limit(options.limit ?? 50);
}

/** Erneut senden (z. B. nach falschem Schlüssel): zurück auf „wartet“ und Status neu prüfen */
export async function resetConversion(tx: Tx, tenantId: string, orderId: string): Promise<boolean> {
  const [row] = await tx
    .update(chatgptAdsConversions)
    .set({ status: "waiting", httpStatus: null, response: null, sentAt: null })
    .where(
      and(
        eq(chatgptAdsConversions.orderId, orderId),
        inArray(chatgptAdsConversions.status, ["failed", "skipped"]),
      ),
    )
    .returning({ orderId: chatgptAdsConversions.orderId });
  if (!row) return false;
  const [order] = await tx
    .select({ status: orders.status })
    .from(orders)
    .where(eq(orders.id, orderId));
  // Höchster erreichter Status zuerst: eine versendete Bestellung war auch bezahlt und neu
  const reached: AdsSendOn[] =
    order?.status === "shipped"
      ? ["shipped", "paid", "new"]
      : order?.status === "paid"
        ? ["paid", "new"]
        : order?.status === "new"
          ? ["new"]
          : [];
  for (const status of reached) await noteAdsConversion(tx, tenantId, orderId, status);
  return true;
}

/* ---------------------------------- Produktfeed ---------------------------------- */

/** Shop der Firma für Feed-Adresse und Links (Hauptdomain, sonst Subdomain) */
export async function chatgptAdsShop(tx: Tx) {
  const [shop] = await tx
    .select({ id: shops.id, slug: shops.slug, name: shops.name, status: shops.status })
    .from(shops)
    .limit(1);
  if (!shop) return null;
  return { ...shop, primaryDomain: await primaryDomain(tx, shop.id) };
}

export interface FeedVariant {
  id: string;
  sku: string;
  ean: string | null;
  optionValues: Record<string, string>;
  priceGross: number;
  stock: number;
  /** Versandgewicht in Gramm; null = keins eingetragen */
  weight: number | null;
  /** Inhalt für den Grundpreis (Tausendstel von contentUnit) */
  contentAmount: number | null;
  contentUnit: string | null;
  /**
   * Befristeter Rabatt (Sprint M19), der gerade läuft: Preis und Zeitraum – Google Shopping
   * bekommt ihn als sale_price, damit Feed und Shop denselben Preis zeigen; null = keiner
   */
  sale?: { price: number; startsAt: string; endsAt: string } | null;
}

export interface FeedImage {
  basePath: string;
  widths: number[];
  variantId: string | null;
}

export interface FeedProduct {
  id: string;
  slug: string;
  title: string;
  description: string;
  /** Marke des Artikels; leer = Marke aus den Einstellungen der App */
  brand: string;
  category: string | null;
  delivery: string;
  membersOnly: boolean;
  subscriptionOnly: boolean;
  box: boolean;
  variants: FeedVariant[];
  images: FeedImage[];
  /** Veröffentlichte Bewertungen (R5); fehlt ohne Bewertungen oder wenn sie im Shop aus sind */
  reviews?: { count: number; average: number };
}

/** Alle aktiven Artikel mit Varianten, Bestand und Bildern – Auswahl und Felder macht der Feed */
export async function listFeedProducts(tx: Tx): Promise<FeedProduct[]> {
  const rows = await tx
    .select({
      id: products.id,
      slug: products.slug,
      title: products.title,
      description: products.description,
      brand: products.brand,
      category: categories.name,
      categoryMembersOnly: categories.membersOnly,
      delivery: products.delivery,
      membersOnly: products.membersOnly,
      subscriptionOnly: products.subscriptionOnly,
      box: sql<boolean>`${products.box} is not null`,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(eq(products.active, true))
    .orderBy(asc(products.createdAt));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const variantRows = await tx
    .select({
      id: variants.id,
      productId: variants.productId,
      sku: variants.sku,
      ean: variants.ean,
      optionValues: variants.optionValues,
      priceGross: variants.priceGross,
      weight: variants.weight,
      contentAmount: variants.contentAmount,
      contentUnit: variants.contentUnit,
      sale: sql<{ price: number; startsAt: string; endsAt: string } | null>`(
        select json_build_object('price', sp.price, 'startsAt', s.starts_at, 'endsAt', s.ends_at)
        from product_sale_prices sp join product_sales s on s.id = sp.sale_id
        where sp.variant_id = ${variants.id} and ${saleActiveSql("s")} limit 1)`,
      // Sets (J): so oft, wie die Inhalte reichen
      stock: sql<number>`case when exists (select 1 from ${products} p
          where p.id = ${variants.productId} and p.is_set)
        then ${setStockSql(sql`${variants.id}`)} else coalesce(${stockLevels.onHand}, 0) end`,
    })
    .from(variants)
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(inArray(variants.productId, ids))
    .orderBy(asc(variants.position));
  const imageRows = await tx
    .select({
      productId: productImages.productId,
      basePath: productImages.basePath,
      widths: productImages.widths,
      variantId: productImages.variantId,
    })
    .from(productImages)
    .where(inArray(productImages.productId, ids))
    .orderBy(asc(productImages.position), asc(productImages.createdAt));
  // Bewertungen (R5) nur, wenn der Shop sie zeigt
  const stats = (await getReviewSettings(tx)).enabled ? await productReviewStats(tx) : new Map();
  return rows.map(({ categoryMembersOnly, ...p }) => ({
    ...p,
    ...(stats.has(p.id) ? { reviews: stats.get(p.id) } : {}),
    membersOnly: p.membersOnly || Boolean(categoryMembersOnly),
    variants: variantRows
      .filter((v) => v.productId === p.id)
      .map(({ productId: _p, ...v }) => ({ ...v, stock: Number(v.stock) })),
    images: imageRows.filter((i) => i.productId === p.id).map(({ productId: _p, ...i }) => i),
  }));
}
