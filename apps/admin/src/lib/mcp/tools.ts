import { z } from "zod";
import {
  bookStock,
  COHORT_STEPS,
  createJob,
  eq,
  getSubscriptionJson,
  listSubscriptionsJson,
  subscriptionMetrics,
  findVariantsBySkus,
  findWarehouse,
  getImportSource,
  getOrderByNumber,
  getOrderItemsSummary,
  CATEGORY_INTRO_MAX,
  CATEGORY_TEXT_MAX,
  listCategories,
  setCategoryTexts,
  listJobs,
  listOrders,
  listProducts,
  listStockOverview,
  getAutomation,
  mhdWeeklyConfig,
  remnantCandidates,
  markOrderPaid,
  BatchError,
  NegativeStockError,
  SetStockError,
  salesReport,
  lastDays,
  marginReport,
  schema,
  shipOrder,
  linesBySku,
  shipPartial,
  shippableItems,
  ShipmentError,
  withTenant,
  CARRIERS,
  MANUAL_STOCK_REASONS,
  type Permission,
  type Carrier,
  type Order,
  LimitError,
  getReviewJson,
  listReviewsJson,
  REVIEW_REPLY_MAX,
  replyToReview,
  ReviewError,
  shopReviewSummary,
  type ReviewJson,
  answerQuestion,
  listQuestionsJson,
  productReviewSummary,
  QUESTION_ANSWER_MAX,
  QuestionError,
  questionStatusCounts,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { parseBestBefore } from "@wawisys/db/batches";
import { ImportGroupError } from "@wawisys/import";
import { loadProductJson, upsertProduct } from "../api/products";
import { productUpsertSchema } from "../api/schemas";
import { db } from "../db";
import { isProvider, PROVIDERS } from "../importers";
import { CONTENT_IMPORT_JOB, type ContentImportReport } from "../jobs/content-import";
import { SHOP_IMPORT_JOB, type ImportReport } from "../jobs/shop-import";
import { normalizeSiteUrl } from "../site-design-fetch";
import { loadUmzugState } from "../umzug-state";
import { isUniqueViolation } from "../signup";
import { runSubscriptionOp, SubscriptionOpError, type SubscriptionOp } from "../subscription-ops";
import { atBerlinDay } from "@wawisys/db/subscriptions";

/*
 * Werkzeuge des MCP-Servers (ENTSCHEIDUNGEN.md, Punkt 26) – die Liste aus KONZEPT.md.
 * Jedes Werkzeug braucht eine Berechtigung (wie die REST-API); schreibende sind als solche
 * markiert, damit Claude vorher nachfragt. Beträge kommen in Cent und lesbar („54,80 €“).
 * Storno ist absichtlich kein Werkzeug: es erstattet Geld und bleibt im Admin.
 */

export interface McpActor {
  tenantId: string;
  /** `api:<id>` bzw. `oauth:<id>` – für Limit und Protokoll, ohne Personendaten */
  tokenId: string;
  /** Aus der Rolle (OAuth) bzw. den Scopes des Schlüssels, siehe @wawisys/db/roles */
  permissions: readonly Permission[];
}

export class ToolError extends Error {}

const money = (cents: number) => ({ cents, text: formatPrice(cents) });
const MAX_OUTPUT = 60_000;

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export function success(data: Record<string, unknown>): ToolResult {
  let text = JSON.stringify(data, null, 1);
  if (text.length > MAX_OUTPUT) text = `${text.slice(0, MAX_OUTPUT)}\n… (gekürzt)`;
  return { content: [{ type: "text", text }], structuredContent: data };
}

export function failure(message: string): ToolResult {
  return { content: [{ type: "text", text: `Fehler: ${message}` }], isError: true };
}

/** Offene Positionen einer zu versendenden Bestellung (für ship_partial, L3) */
type OpenItems = { sku: string; title: string; ordered: number; shipped: number; open: number }[];

function orderJson(o: Order, items?: string, open?: OpenItems) {
  return {
    number: o.number,
    created_at: o.createdAt.toISOString(),
    status: o.status,
    ...(o.channel !== "shop" ? { channel: o.channel } : {}),
    ...(o.partiallyShippedAt ? { partially_shipped: true } : {}),
    test: o.test,
    payment: o.paymentProvider,
    total: money(o.total),
    ...(o.discountCode ? { discount_code: o.discountCode, discount: money(o.discount) } : {}),
    customer: o.billingAddress.name,
    city: `${o.shippingAddress.postalCode} ${o.shippingAddress.city} (${o.shippingAddress.country})`,
    ...(items ? { items } : {}),
    ...(open && open.length > 0 ? { open_items: open } : {}),
    ...(o.trackingNumber ? { tracking: `${o.carrier ?? ""} ${o.trackingNumber}`.trim() } : {}),
  };
}

const shopIsLive = async (tenantId: string) =>
  withTenant(db, tenantId, async (tx) => {
    const [shop] = await tx.select({ status: schema.shops.status }).from(schema.shops);
    return shop?.status === "live";
  });

interface Tool<Shape extends z.ZodRawShape> {
  title: string;
  description: string;
  /** Eins dieser Rechte reicht zum Aufruf; feiner prüft das Werkzeug selbst */
  permission: Permission | readonly Permission[];
  readOnly: boolean;
  input: Shape;
  run: (actor: McpActor, args: z.infer<z.ZodObject<Shape>>) => Promise<Record<string, unknown>>;
}

export const tool = <Shape extends z.ZodRawShape>(t: Tool<Shape>) => t;

export const TOOLS = {
  wawisys_search_products: tool({
    title: "Artikel suchen",
    description:
      "Artikel mit Varianten, Preisen (Cent, brutto), Bestand und Bildern suchen – nach Titel, SKU oder EAN. Ohne Suchbegriff die neuesten.",
    permission: "products:read",
    readOnly: true,
    input: {
      query: z.string().trim().max(200).optional().describe("Titel, SKU oder EAN (Teil reicht)"),
      status: z.enum(["active", "inactive"]).optional(),
      limit: z.number().int().min(1).max(50).default(20),
      offset: z.number().int().min(0).default(0),
    },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        const items = await listProducts(
          tx,
          { q: args.query, status: args.status },
          { limit: args.limit, offset: args.offset },
        );
        const names = new Map((await listCategories(tx)).map((c) => [c.id, c.name]));
        const products = [];
        for (const item of items) products.push(await loadProductJson(tx, item.id, names));
        return { count: products.length, offset: args.offset, products };
      });
    },
  }),

  wawisys_upsert_product: tool({
    title: "Artikel anlegen oder ändern",
    description:
      "Artikel per SKU anlegen oder aktualisieren (Titel, Adresse im Shop als slug, Beschreibung, Marke, Herstellernummern (part_numbers), passende Gerätemodelle (fits_models), Suchwörter, SEO-Titel, Meta-Beschreibung und Hauptkeyword, häufige Fragen (faq), Kategorie, Preise in Cent brutto, Steuersatz, Optionen, Bestand als Zielwert, Inhalt für den Grundpreis wie „250 g“, Staffelpreise für alle Kunden als tiers: in Prozent am Artikel oder als fester Preis an der Variante). Nur angegebene Felder ändern sich. Schreibt – vorher mit der Person abstimmen.",
    permission: "products:write",
    readOnly: false,
    input: productUpsertSchema.shape,
    async run(actor, args) {
      try {
        const result = await upsertProduct(actor.tenantId, args, "Claude");
        return { outcome: result.outcome, product: result.product };
      } catch (error) {
        if (error instanceof ImportGroupError || error instanceof LimitError) {
          throw new ToolError(error.message);
        }
        if (isUniqueViolation(error)) {
          throw new ToolError("Eine der SKUs gehört bereits zu einem anderen Artikel.");
        }
        throw error;
      }
    },
  }),

  wawisys_list_categories: tool({
    title: "Kategorien lesen",
    description:
      "Alle Kategorien in Shop-Reihenfolge mit ID, Adresse, Einleitung (intro, oben auf der Kategorieseite) und Text (description, unter den Artikeln). Für SEO-Titel, Meta-Beschreibung und Fragen: wawisys_seo_read.",
    permission: "products:read",
    readOnly: true,
    input: {},
    async run(actor) {
      const rows = await withTenant(db, actor.tenantId, (tx) => listCategories(tx));
      return {
        count: rows.length,
        categories: rows.map((c) => ({
          id: c.id,
          name: c.name,
          path: `/kategorie/${c.slug}`,
          intro: c.intro,
          description: c.description,
          members_only: c.membersOnly,
        })),
      };
    },
  }),

  wawisys_update_category: tool({
    title: "Kategorie-Text setzen",
    description:
      "Setzt Name, Einleitung (intro: ein bis zwei Sätze, steht unter der Überschrift) und/oder Text (description: unter den Artikeln) einer Kategorie. Textformat: Absätze mit Leerzeile, # Zwischenüberschrift (H2), - Punkt, **fett**, [Link](/produkt/…). Leer = kein Text. Nur belegte Aussagen. Wirkt sofort im Shop – Text vorher mit der Person abstimmen.",
    permission: "products:write",
    readOnly: false,
    input: {
      id: z.string().uuid("Unbekannte Kategorie – id aus wawisys_list_categories nehmen."),
      name: z.string().trim().min(2).max(80).optional(),
      intro: z
        .string()
        .max(CATEGORY_INTRO_MAX, `Einleitung höchstens ${CATEGORY_INTRO_MAX} Zeichen.`)
        .optional(),
      description: z
        .string()
        .max(CATEGORY_TEXT_MAX, `Text höchstens ${CATEGORY_TEXT_MAX} Zeichen.`)
        .optional(),
    },
    async run(actor, args) {
      const { id, ...texts } = args;
      if (Object.values(texts).every((v) => v === undefined))
        throw new ToolError("Nichts zu ändern – name, intro oder description angeben.");
      const saved = await withTenant(db, actor.tenantId, (tx) => setCategoryTexts(tx, id, texts));
      if (!saved) throw new ToolError("Diese Kategorie gibt es nicht (id prüfen).");
      return {
        outcome: "updated",
        id: saved.id,
        path: `/kategorie/${saved.slug}`,
        changed: Object.entries(texts)
          .filter(([, v]) => v !== undefined)
          .map(([k]) => k),
      };
    },
  }),

  wawisys_adjust_stock: tool({
    title: "Bestand buchen",
    description:
      "Bestand einer Variante (per SKU) um eine Menge ändern und im Lagerjournal festhalten: receipt = Wareneingang (+), shrinkage = Schwund (−), correction = Korrektur (±). Optional warehouse = Name des Lagers, sonst das Standard-Lager. Beim Wareneingang optional batch (Chargennummer) und best_before (MHD, z. B. 2027-03-31); bei Chargenpflicht ist batch nötig. Schreibt.",
    permission: "stock:write",
    readOnly: false,
    input: {
      sku: z.string().trim().min(1).max(64),
      quantity: z
        .number()
        .int()
        .min(-100_000)
        .max(100_000)
        .refine((n) => n !== 0, "Menge darf nicht 0 sein."),
      reason: z.enum(MANUAL_STOCK_REASONS),
      note: z.string().trim().max(200).optional(),
      warehouse: z.string().trim().min(1).max(60).optional(),
      batch: z
        .string()
        .trim()
        .min(1)
        .max(40)
        .optional()
        .describe("Chargennummer, nur Wareneingang"),
      best_before: z
        .string()
        .trim()
        .max(10)
        .optional()
        .describe("MHD der Charge, JJJJ-MM-TT oder TT.MM.JJJJ"),
    },
    async run(actor, args) {
      if ((args.batch || args.best_before) && args.reason !== "receipt")
        throw new ToolError("Charge und MHD gibt es nur beim Wareneingang.");
      if (args.best_before && !args.batch) throw new ToolError("Zum MHD gehört eine Charge.");
      const bestBefore = parseBestBefore(args.best_before ?? "");
      if (bestBefore === "invalid") throw new ToolError("MHD bitte als JJJJ-MM-TT angeben.");
      if (args.reason === "receipt" && args.quantity < 0)
        throw new ToolError("Wareneingang muss positiv sein.");
      if (args.reason === "shrinkage" && args.quantity > 0)
        throw new ToolError("Schwund muss negativ sein.");
      return withTenant(db, actor.tenantId, async (tx) => {
        const [variant] = await findVariantsBySkus(tx, [args.sku]);
        if (!variant) throw new ToolError(`Keine Variante mit SKU ${args.sku}.`);
        const warehouse = args.warehouse ? await findWarehouse(tx, args.warehouse) : null;
        if (args.warehouse && !warehouse) throw new ToolError(`Kein Lager „${args.warehouse}“.`);
        // Chargenpflicht (M2): Wareneingang nur mit Charge
        if (args.reason === "receipt" && !args.batch) {
          const [row] = await tx
            .select({ tracked: schema.products.batchTracked })
            .from(schema.variants)
            .innerJoin(schema.products, eq(schema.products.id, schema.variants.productId))
            .where(eq(schema.variants.id, variant.id));
          if (row?.tracked) throw new ToolError("Bitte die Charge angeben (Chargenpflicht).");
        }
        try {
          const onHand = await bookStock(tx, actor.tenantId, {
            variantId: variant.id,
            warehouseId: warehouse?.id ?? null,
            quantity: args.quantity,
            reason: args.reason,
            note: args.note ?? "Über Claude gebucht",
            batch: args.batch ? { number: args.batch, bestBefore } : null,
          });
          return {
            sku: args.sku,
            booked: args.quantity,
            reason: args.reason,
            warehouse: warehouse?.name ?? "Standard-Lager",
            stock: onHand,
          };
        } catch (error) {
          if (error instanceof NegativeStockError)
            throw new ToolError("Der Bestand würde negativ.");
          if (error instanceof SetStockError || error instanceof BatchError)
            throw new ToolError(error.message);
          throw error;
        }
      });
    },
  }),

  wawisys_low_stock: tool({
    title: "Niedriger Bestand",
    description:
      "Varianten, deren Bestand am oder unter dem Mindestbestand liegt (oder ausverkauft ist) – für Fragen wie „Was läuft leer?“.",
    permission: "stock:read",
    readOnly: true,
    input: {
      query: z.string().trim().max(200).optional().describe("Optional nach Titel/SKU filtern"),
    },
    async run(actor, args) {
      const rows = await withTenant(db, actor.tenantId, (tx) =>
        listStockOverview(tx, { q: args.query, lowOnly: true }),
      );
      return {
        count: rows.length,
        variants: rows.slice(0, 200).map((r) => ({
          title: r.productTitle,
          options: r.optionValues,
          sku: r.sku,
          stock: r.onHand,
          min_stock: r.minStock,
        })),
      };
    },
  }),

  wawisys_remnant_candidates: tool({
    title: "Mögliche Restposten",
    description:
      "Artikel, die aus dem Lager müssen (KI Automat, Sprint M15): Haken „Restbestand“ oder Ladenhüter (lange kein Verkauf, Bestand reicht zu lange), mit Grund, Bestand, gebundenem Warenwert und dem Restposten-Preis. Reihenfolge wie im Wochenlauf. Nur lesen.",
    permission: "products:read",
    readOnly: true,
    input: {
      limit: z.number().int().min(1).max(100).default(20),
    },
    async run(actor, args) {
      const list = await withTenant(db, actor.tenantId, async (tx) => {
        const config = mhdWeeklyConfig((await getAutomation(tx, actor.tenantId)).config);
        return remnantCandidates(tx, new Date(), {
          auto: config.remnantAuto
            ? {
                days: config.remnantDays,
                months: config.remnantMonths,
                percent: config.remnantPercent,
              }
            : null,
        });
      });
      return {
        count: list.length,
        candidates: list.slice(0, args.limit).map((c) => ({
          title: c.productTitle,
          source: c.source === "flag" ? "Haken am Artikel" : "Ladenhüter",
          reason: c.reason,
          stock: c.stock,
          bound_value: c.rank,
          price: c.currentPrice,
          remnant_price: c.newPrice,
          percent: c.percent,
        })),
      };
    },
  }),

  wawisys_list_orders: tool({
    title: "Bestellungen",
    description:
      "Bestellungen nach Status (new = offen, paid = zu versenden, shipped, cancelled) und Zeitraum (letzte N Tage), neueste zuerst, mit Positionen.",
    permission: "orders:read",
    readOnly: true,
    input: {
      status: z.enum(["new", "paid", "shipped", "cancelled"]).optional(),
      days: z.number().int().min(1).max(365).optional(),
      limit: z.number().int().min(1).max(100).default(25),
    },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        const since = args.days ? new Date(Date.now() - args.days * 86_400_000) : undefined;
        const orders = await listOrders(tx, { status: args.status, since, limit: args.limit });
        const items = await getOrderItemsSummary(
          tx,
          orders.map((o) => o.id),
        );
        // Zu versendende Bestellungen: offene Mengen je Artikelnummer (für ship_partial)
        const open = new Map<string, OpenItems>();
        for (const o of orders)
          if (o.status === "paid" && o.ships)
            open.set(
              o.id,
              (await shippableItems(tx, o.id))
                .filter((i) => i.open > 0)
                .map((i) => ({
                  sku: i.sku,
                  title: i.label ? `${i.title} (${i.label})` : i.title,
                  ordered: i.quantity,
                  shipped: i.shipped,
                  open: i.open,
                })),
            );
        return {
          count: orders.length,
          orders: orders.map((o) => orderJson(o, items.get(o.id), open.get(o.id))),
        };
      });
    },
  }),

  wawisys_update_order: tool({
    title: "Bestellung bearbeiten",
    description:
      "Bestellung per Nummer bearbeiten: mark_paid = Zahlungseingang (Vorkasse) bestätigen; ship = als versendet markieren (alles, bzw. der Rest nach Teillieferungen), optional mit Versanddienst und Sendungsnummer – der Kunde bekommt eine Mail mit Rechnung; ship_partial = Teillieferung mit items (Artikelnummer und Menge, offene Mengen zeigt wawisys_list_orders als open_items) – der Kunde bekommt eine Mail mit dem, was noch folgt; ist damit alles raus, ist es der normale Versand. eBay und Amazon bekommen jede Sendung gemeldet. Stornieren geht nur im Admin. Schreibt.",
    permission: ["orders:pay", "orders:ship"],
    readOnly: false,
    input: {
      number: z.number().int().min(1),
      action: z.enum(["mark_paid", "ship", "ship_partial"]),
      items: z
        .array(
          z.object({
            sku: z.string().trim().min(1).max(100),
            quantity: z.number().int().min(1).max(10_000),
          }),
        )
        .min(1)
        .max(100)
        .optional(),
      carrier: z.enum(Object.keys(CARRIERS) as [Carrier, ...Carrier[]]).optional(),
      tracking_number: z
        .string()
        .trim()
        .max(60)
        .regex(/^[A-Za-z0-9 -]*$/)
        .optional(),
    },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        const order = await getOrderByNumber(tx, args.number);
        if (!order) throw new ToolError(`Keine Bestellung ${args.number}.`);
        if (args.action === "mark_paid") {
          if (!actor.permissions.includes("orders:pay")) {
            throw new ToolError("Zahlungseingänge bestätigen darf dieser Zugang nicht.");
          }
          if (order.paymentProvider !== "prepayment") {
            throw new ToolError("Nur Vorkasse wird von Hand als bezahlt markiert.");
          }
          if (!(await markOrderPaid(tx, actor.tenantId, order.id))) {
            throw new ToolError(
              `Bestellung ${args.number} ist nicht offen (Status ${order.status}).`,
            );
          }
          return { number: args.number, status: "paid" };
        }
        if (!actor.permissions.includes("orders:ship")) {
          throw new ToolError("Versenden darf dieser Zugang nicht.");
        }
        const trackingNumber = args.tracking_number?.replace(/\s+/g, "") || null;
        if (args.action === "ship_partial") {
          if (!args.items?.length)
            throw new ToolError("ship_partial braucht items mit Artikelnummer und Menge.");
          try {
            const lines = await linesBySku(tx, order.id, args.items);
            const result = await shipPartial(tx, actor.tenantId, order.id, {
              lines,
              carrier: args.carrier ?? null,
              trackingNumber,
            });
            return result.status === "shipped"
              ? { number: args.number, status: "shipped", changed: "shipped" }
              : { number: args.number, status: "partially_shipped", shipment: result.number };
          } catch (error) {
            if (error instanceof ShipmentError) throw new ToolError(error.message);
            throw error;
          }
        }
        const result = await shipOrder(tx, actor.tenantId, order.id, {
          carrier: args.carrier ?? null,
          trackingNumber,
        });
        if (!result) throw new ToolError("Nur bezahlte Bestellungen lassen sich versenden.");
        return { number: args.number, status: "shipped", changed: result };
      });
    },
  }),

  wawisys_sales_report: tool({
    title: "Umsatzbericht",
    description:
      "Umsatz (bezahlt/versendet, brutto) der letzten N Tage, Anzahl Bestellungen, Durchschnitt, Vergleich zum gleich langen Zeitraum davor und die zehn umsatzstärksten Artikel. Mit Recht „Einkauf ansehen“ zusätzlich Umsatz netto, Wareneinsatz, Rohertrag und Marge (netto ohne Versand, Rückgaben abgezogen). Vor der Eröffnung des Shops mit Testbestellungen.",
    permission: "reports:read",
    readOnly: true,
    input: { days: z.number().int().min(1).max(365).default(30) },
    async run(actor, args) {
      const includeTest = !(await shopIsLive(actor.tenantId));
      const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
      const withMargin = actor.permissions.includes("purchasing:read");
      const [r, m] = await withTenant(db, actor.tenantId, async (tx) => [
        await salesReport(tx, args.days, { includeTest }),
        withMargin ? await marginReport(tx, lastDays(today, args.days), { includeTest }) : null,
      ]);
      const change = (now: number, before: number) =>
        before === 0 ? null : Math.round(((now - before) / before) * 1000) / 10;
      return {
        days: r.days,
        includes_test_orders: includeTest,
        revenue: money(r.revenue),
        orders: r.orders,
        average_order: money(r.averageOrder),
        discounts: money(r.discounts),
        previous_period: {
          revenue: money(r.previous.revenue),
          orders: r.previous.orders,
          revenue_change_percent: change(r.revenue, r.previous.revenue),
        },
        top_products: r.topProducts.map((p) => ({
          title: p.title,
          quantity: p.quantity,
          revenue: money(p.revenue),
        })),
        ...(m
          ? {
              margin: {
                revenue_net: money(m.totals.revenue),
                cost_of_goods: money(m.totals.cost),
                gross_profit: money(m.totals.profit),
                margin_percent: m.totals.margin,
                revenue_without_purchase_price: money(m.totals.revenue - m.totals.costedRevenue),
                purchase_price_partly_estimated: m.totals.estimated,
                previous_gross_profit: money(m.previous.profit),
              },
            }
          : {}),
      };
    },
  }),

  wawisys_list_subscriptions: tool({
    title: "Kundenabos",
    description:
      "Kundenabos auflisten (neueste zuerst) oder eines per Nummer lesen: Status, Plan und Takt, nächste Lieferung, Positionen, Kündigung. Beträge stehen in der Auswertung (wawisys_subscription_report).",
    permission: "subscriptions:read",
    readOnly: true,
    input: {
      number: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Abo-Nummer – liefert nur dieses Abo"),
      status: z.enum(["active", "paused", "cancelled", "ended", "failed"]).optional(),
      limit: z.number().int().min(1).max(50).default(20),
      offset: z.number().int().min(0).default(0),
    },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        if (args.number !== undefined) {
          const [row] = await tx
            .select({ id: schema.subscriptionContracts.id })
            .from(schema.subscriptionContracts)
            .where(eq(schema.subscriptionContracts.number, args.number));
          const one = row ? await getSubscriptionJson(tx, row.id) : null;
          if (!one) throw new ToolError(`Abo ${args.number} gibt es nicht.`);
          return { subscription: one };
        }
        const subscriptions = await listSubscriptionsJson(tx, {
          status: args.status,
          limit: args.limit,
          offset: args.offset,
        });
        return { count: subscriptions.length, subscriptions };
      });
    },
  }),
  wawisys_subscription_report: tool({
    title: "Abo-Auswertung",
    description:
      "Kennzahlen der Kundenabos: laufende Abos, MRR (Cent, brutto), Umsatzprognose 30/90 Tage, je Monat neue Abos, Abgänge und Abwanderung (12 Monate), Bindung nach Startmonat, Kündigungsgründe. Begriffe wie unter Abos → Auswertung im Admin.",
    permission: "subscriptions:read",
    readOnly: true,
    input: {},
    async run(actor) {
      const m = await withTenant(db, actor.tenantId, (tx) => subscriptionMetrics(tx));
      return {
        running: m.running,
        paused: m.paused,
        mrr: money(m.mrr),
        forecast_30_days: money(m.forecast30),
        forecast_90_days: money(m.forecast90),
        months: m.months.map((r) => ({
          month: r.month,
          started: r.started,
          stopped: r.stopped,
          running_at_start: r.runningAtStart,
          churn_rate: r.churnRate,
        })),
        cohorts: m.cohorts.map((c) => ({
          start_month: c.month,
          size: c.size,
          retention: Object.fromEntries(COHORT_STEPS.map((k, i) => [`${k}m`, c.retention[i]])),
        })),
        cancel_reasons: m.reasons,
      };
    },
  }),
  wawisys_update_subscription: tool({
    title: "Kundenabo ändern",
    description:
      "Ein Kundenabo per Nummer pausieren (until = Datum JJJJ-MM-TT, ohne = auf Widerruf), fortsetzen (next = Datum der nächsten Lieferung, ohne = bisheriger Termin bzw. morgen), die nächste Lieferung überspringen oder kündigen (mode next = zur nächsten möglichen Lieferung, now = sofort). Schreibt und schickt dem Kunden eine Mail – vorher immer mit der Person abstimmen, welches Abo und was genau.",
    permission: "subscriptions:write",
    readOnly: false,
    input: {
      number: z.number().int().positive().describe("Abo-Nummer"),
      action: z.enum(["pause", "resume", "skip", "cancel"]),
      until: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe("Pausieren bis (JJJJ-MM-TT)"),
      next: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe("Fortsetzen: nächste Lieferung am (JJJJ-MM-TT)"),
      mode: z
        .enum(["next", "now"])
        .default("next")
        .describe("Kündigen: zur nächsten Lieferung oder sofort"),
      reason: z.string().max(2000).optional().describe("Kündigungsgrund (für den Verlauf)"),
    },
    async run(actor, args) {
      const day = (v: string | undefined) => {
        if (!v) return undefined;
        const date = atBerlinDay(v, new Date("2026-01-01T08:00:00Z"));
        if (!date) throw new ToolError(`Ungültiges Datum ${v}.`);
        return date;
      };
      const [row] = await withTenant(db, actor.tenantId, (tx) =>
        tx
          .select({ id: schema.subscriptionContracts.id })
          .from(schema.subscriptionContracts)
          .where(eq(schema.subscriptionContracts.number, args.number)),
      );
      if (!row) throw new ToolError(`Abo ${args.number} gibt es nicht.`);
      const op: SubscriptionOp =
        args.action === "pause"
          ? { action: "pause", until: day(args.until) }
          : args.action === "resume"
            ? { action: "resume", next: day(args.next) }
            : args.action === "skip"
              ? { action: "skip" }
              : { action: "cancel", mode: args.mode, reason: args.reason };
      try {
        const subscription = await runSubscriptionOp(actor.tenantId, actor.tokenId, row.id, op);
        return { done: args.action, subscription };
      } catch (error) {
        if (error instanceof SubscriptionOpError) throw new ToolError(error.message);
        throw error;
      }
    },
  }),
  wawisys_import: tool({
    title: "Umzug (Import)",
    description:
      "Umzug aus Shopify, WooCommerce, Shopware 6, plentyONE, weclapp oder Billbee: status = verbundene Quellen, letzter Bericht, Seiten und Blog sowie der Stand des Umzugs-Assistenten (Schritte, nächster Schritt); dryrun = Probelauf der Artikel starten (schreibt nichts); import = Import bzw. erneuten Abgleich der Artikel starten (schreibt); content_dryrun/content_import = Seiten und Blog von der Adresse des bisherigen Shops (url) zählen bzw. als Entwürfe übernehmen. Verbinden, Design-Entscheidung und Vorschau-Bestätigung gehen nur im Admin (Einstellungen → Umzug → Umzugs-Assistent).",
    permission: "import:run",
    readOnly: false,
    input: {
      action: z.enum(["status", "dryrun", "import", "content_dryrun", "content_import"]),
      provider: z
        .enum(["shopify", "woocommerce", "shopware", "plenty", "weclapp", "billbee"])
        .optional(),
      url: z.string().max(300).optional(),
    },
    async run(actor, args) {
      if (args.action === "status") {
        const wizard = await loadUmzugState(actor.tenantId);
        return withTenant(db, actor.tenantId, async (tx) => {
          const [latest] = await listJobs(tx, SHOP_IMPORT_JOB, 1);
          const running = latest && (latest.status === "queued" || latest.status === "running");
          const sources = [];
          for (const provider of Object.keys(PROVIDERS)) {
            const source = await getImportSource(tx, provider);
            if (!source) continue;
            const report = source.lastReport as ImportReport | null;
            sources.push({
              provider,
              shop: source.shopName ?? source.shopDomain,
              last_run: report
                ? {
                    mode: report.mode,
                    finished_at: report.finishedAt ?? null,
                    products: report.products,
                    images: report.images,
                    customers: report.customers,
                    redirects: report.redirects,
                    errors: report.errors.slice(0, 20),
                    warnings: report.warnings.slice(0, 20),
                  }
                : null,
            });
          }
          const content = wizard.contentJob;
          const contentReport = content?.result as ContentImportReport | null | undefined;
          return {
            running: Boolean(running),
            sources,
            content: content
              ? {
                  status: content.status,
                  error: content.error,
                  mode: contentReport?.mode ?? null,
                  site: contentReport?.site ?? null,
                  pages: contentReport?.pages ?? null,
                  posts: contentReport?.posts ?? null,
                  created: contentReport?.created ?? null,
                  updated: contentReport?.updated ?? null,
                  legal: contentReport?.legal ?? [],
                  redirects: contentReport?.redirects ?? null,
                  warnings: contentReport?.warnings.slice(0, 20) ?? [],
                }
              : null,
            assistant: {
              started: Boolean(wizard.plan),
              provider: wizard.provider,
              next_step: wizard.current,
              steps: wizard.steps.map((s) => ({
                key: s.key,
                title: s.title,
                done: s.done,
                hint: s.hint,
              })),
              link: "/einstellungen/umzug/assistent",
            },
          };
        });
      }
      if (args.action === "content_dryrun" || args.action === "content_import") {
        const site = normalizeSiteUrl(args.url ?? "");
        if (!site)
          throw new ToolError("Bitte url angeben: die Adresse des bisherigen Shops (https://…).");
        return withTenant(db, actor.tenantId, async (tx) => {
          const [latest] = await listJobs(tx, CONTENT_IMPORT_JOB, 1);
          if (latest && (latest.status === "queued" || latest.status === "running"))
            throw new ToolError(
              "Es läuft schon ein Umzug der Inhalte; bitte warten (action status).",
            );
          const mode = args.action === "content_import" ? "import" : "dryrun";
          await createJob(tx, actor.tenantId, {
            type: CONTENT_IMPORT_JOB,
            payload: { url: `${site.origin}/`, mode },
            status: "queued",
          });
          return {
            started: args.action,
            site: site.host,
            hint:
              mode === "import"
                ? "Alles kommt als Entwurf unter „Content“; veröffentlichen kann die Person im Admin. Fortschritt mit action status."
                : "Fortschritt mit action status abfragen.",
          };
        });
      }
      return withTenant(db, actor.tenantId, async (tx) => {
        const [latest] = await listJobs(tx, SHOP_IMPORT_JOB, 1);
        const running = latest && (latest.status === "queued" || latest.status === "running");
        if (!args.provider || !isProvider(args.provider))
          throw new ToolError("Bitte provider angeben.");
        if (!(await getImportSource(tx, args.provider))) {
          throw new ToolError(
            `${PROVIDERS[args.provider].label} ist nicht verbunden (Einstellungen → Umzug im Admin).`,
          );
        }
        if (running) throw new ToolError("Es läuft schon ein Umzug; bitte warten (action status).");
        await createJob(tx, actor.tenantId, {
          type: SHOP_IMPORT_JOB,
          payload: { provider: args.provider, mode: args.action },
          status: "queued",
        });
        return {
          started: args.action,
          provider: args.provider,
          hint: "Fortschritt mit action status abfragen.",
        };
      });
    },
  }),

  wawisys_list_reviews: tool({
    title: "Bewertungen",
    description:
      "Bewertungen lesen (bestätigte, neueste zuerst) oder eine per id: Sterne, Titel, Text, Name wie im Shop („Vorname N.“), Artikel, Status (pending = wartet auf Prüfung, published, hidden), verifizierter Kauf, mit Dankeschön bewertet, Antwort des Shops. type product = Artikelbewertung, shop = Shopbewertung (Service, Versand; product ist dann null). Dazu Durchschnitt und Anzahl aller veröffentlichten Artikel- und Shopbewertungen. Ohne E-Mail-Adressen.",
    permission: "reviews:read",
    readOnly: true,
    input: {
      id: z.uuid().optional().describe("Eine Bewertung per id"),
      status: z.enum(["pending", "published", "hidden"]).optional(),
      rating: z.number().int().min(1).max(5).optional().describe("Nur mit genau diesen Sternen"),
      unanswered: z.boolean().optional().describe("true = nur ohne Antwort des Shops"),
      type: z
        .enum(["product", "shop"])
        .optional()
        .describe("Nur Artikel- bzw. nur Shopbewertungen"),
      product_sku: z
        .string()
        .max(100)
        .optional()
        .describe("Nur zu diesem Artikel (SKU einer Variante)"),
      limit: z.number().int().min(1).max(50).default(20),
      offset: z.number().int().min(0).default(0),
    },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        const strip = ({ email: _e, ...r }: ReviewJson) => r;
        if (args.id) {
          const one = await getReviewJson(tx, args.id);
          if (!one) throw new ToolError("Diese Bewertung gibt es nicht.");
          return { review: strip(one) };
        }
        let productId: string | undefined;
        if (args.product_sku) {
          const [variant] = await findVariantsBySkus(tx, [args.product_sku]);
          if (!variant) throw new ToolError(`Keinen Artikel mit SKU ${args.product_sku} gefunden.`);
          productId = variant.productId;
        }
        const reviews = await listReviewsJson(tx, {
          status: args.status,
          stars: args.rating,
          unanswered: args.unanswered,
          productId,
          kind: args.type,
          limit: args.limit,
          offset: args.offset,
        });
        const summary = await shopReviewSummary(tx);
        const shop = await productReviewSummary(tx, null);
        return {
          published: { count: summary.count, average: summary.average },
          published_shop_reviews: { count: shop.count, average: shop.average },
          count: reviews.length,
          reviews: reviews.map(strip),
        };
      });
    },
  }),
  wawisys_reply_review: tool({
    title: "Auf Bewertung antworten",
    description:
      "Öffentliche Antwort des Shops auf eine Bewertung setzen, ändern oder mit leerem Text entfernen. Die Antwort steht im Shop unter der Bewertung; mit notify (Standard) bekommt die Person eine Mail. Vorher immer den genauen Text mit der Person abstimmen – sachlich, ohne Kundendaten, ohne Rabatt gegen Änderung der Bewertung.",
    permission: "reviews:write",
    readOnly: false,
    input: {
      id: z.uuid().describe("id der Bewertung (aus wawisys_list_reviews)"),
      reply: z.string().max(REVIEW_REPLY_MAX).describe("Antworttext; leer = Antwort entfernen"),
      notify: z.boolean().default(true).describe("Person per Mail benachrichtigen"),
    },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        let result: "saved" | "removed";
        try {
          result = await replyToReview(tx, args.id, args.reply, { notify: args.notify });
        } catch (error) {
          if (error instanceof ReviewError) throw new ToolError(error.message);
          throw error;
        }
        const review = await getReviewJson(tx, args.id);
        return {
          result,
          mail: result === "saved" && args.notify,
          review: review ? { id: review.id, rating: review.rating, reply: review.reply } : null,
        };
      });
    },
  }),
  wawisys_list_questions: tool({
    title: "Kundenfragen",
    description:
      "Kundenfragen zu Artikeln lesen, offene zuerst: Frage, Name wie im Shop, Artikel, Status (open = wartet auf Antwort, answered = mit Antwort im Shop, hidden = verborgen), Antwort. Im Shop stehen nur beantwortete Fragen. Ohne E-Mail-Adressen.",
    permission: "reviews:read",
    readOnly: true,
    input: {
      status: z.enum(["open", "answered", "hidden"]).optional(),
      product_sku: z
        .string()
        .max(100)
        .optional()
        .describe("Nur zu diesem Artikel (SKU einer Variante)"),
      limit: z.number().int().min(1).max(50).default(20),
    },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        let productId: string | undefined;
        if (args.product_sku) {
          const [variant] = await findVariantsBySkus(tx, [args.product_sku]);
          if (!variant) throw new ToolError(`Keinen Artikel mit SKU ${args.product_sku} gefunden.`);
          productId = variant.productId;
        }
        const questions = await listQuestionsJson(tx, {
          status: args.status,
          productId,
          limit: args.limit,
        });
        const counts = await questionStatusCounts(tx);
        return {
          open: counts.open,
          answered: counts.answered,
          // Ohne E-Mail-Adressen (undefined fällt im JSON weg)
          questions: questions.map((q) => ({ ...q, email: undefined })),
        };
      });
    },
  }),
  wawisys_answer_question: tool({
    title: "Kundenfrage beantworten",
    description:
      "Antwort des Shops auf eine Kundenfrage setzen, ändern oder mit leerem Text entfernen (dann ist die Frage wieder offen und nicht mehr im Shop). Mit Antwort erscheint die Frage beim Artikel; bei der ersten Antwort bekommt die Person mit notify (Standard) eine Mail. Vorher immer den genauen Text mit der Person abstimmen – sachlich, ohne Kundendaten.",
    permission: "reviews:write",
    readOnly: false,
    input: {
      id: z.uuid().describe("id der Frage (aus wawisys_list_questions)"),
      answer: z.string().max(QUESTION_ANSWER_MAX).describe("Antworttext; leer = Antwort entfernen"),
      notify: z.boolean().default(true).describe("Person per Mail benachrichtigen"),
    },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        let result: "answered" | "removed";
        try {
          result = await answerQuestion(tx, args.id, args.answer, { notify: args.notify });
        } catch (error) {
          if (error instanceof QuestionError) throw new ToolError(error.message);
          throw error;
        }
        const [question] = await listQuestionsJson(tx, { ids: [args.id], limit: 1 });
        return {
          result,
          question: question
            ? { id: question.id, status: question.status, answer: question.answer }
            : null,
        };
      });
    },
  }),
} as const;

export type ToolName = keyof typeof TOOLS;
