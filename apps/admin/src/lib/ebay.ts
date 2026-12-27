import {
  cancelMarketplaceOrder,
  EBAY_URLS,
  EbayAuthError,
  ebayBulkPriceQuantity,
  ebayCarrier,
  ebayCategorySuggestions,
  ebayCreateOffer,
  ebayEnsureLocation,
  EbayError,
  ebayFindOffer,
  ebayInventoryItem,
  ebayListingProblems,
  ebayOffer,
  ebayOptInPolicies,
  ebayOrder,
  ebayOrdersSince,
  ebayOrderState,
  ebayPolicies,
  ebayPublishOffer,
  ebayPutInventoryItem,
  ebayRefresh,
  ebayShip,
  ebayUpdateOffer,
  ebayWithdrawOffer,
  getListing,
  getMarketplaceConnection,
  importMarketplaceOrder,
  listingSource,
  listingsToPush,
  marketplaceContext,
  marketplaceTenants,
  markListingPushed,
  markShipmentReported,
  marketplaceLines,
  shipmentName,
  normalizeEbayOrder,
  openRefreshToken,
  recordMarketplaceSync,
  setListingResult,
  shipmentsToReport,
  updateMarketplaceSettings,
  withTenant,
  type EbayCall,
  type EbayCategory,
  type EbayConfig,
  type EbayPolicies,
} from "@wawisys/db";
import { db } from "./db";
import { env } from "./env";
import { secretKeys } from "./secret-box";
import { shopUrl } from "./urls";

/*
 * eBay in der Verwaltung (Phase N, docs/MARKTPLAETZE.md): verbinden, Angebote einstellen und
 * beenden, alle fünf Minuten abgleichen – Bestand und Preis hin, bezahlte Bestellungen her,
 * Versand mit Sendungsnummer hin. Die Aufrufe selbst stehen in packages/db/src/ebay.ts.
 */

export const EBAY_REDIRECT_PATH = "/api/ebay/verbinden";
export const EBAY_DELETION_PATH = "/api/ebay/konto-loeschung";
/** Cookie für die Rückkehr von eBay: zufälliger state und die Firma (CSRF-Schutz, 10 min) */
export const EBAY_STATE_COOKIE = "wws_ebay_state";
/** Versandort bei eBay, den wawisys aus der Firmenadresse anlegt */
export const EBAY_LOCATION_KEY = "wawisys";

export function ebayConfigured(): boolean {
  return Boolean(env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET && env.EBAY_RUNAME);
}

export function ebayConfig(): EbayConfig {
  return {
    clientId: env.EBAY_CLIENT_ID ?? "",
    clientSecret: env.EBAY_CLIENT_SECRET ?? "",
    ruName: env.EBAY_RUNAME ?? "",
    urls: env.EBAY_TEST_URL
      ? { api: env.EBAY_TEST_URL, apiz: env.EBAY_TEST_URL, auth: env.EBAY_TEST_URL }
      : EBAY_URLS[env.EBAY_ENVIRONMENT],
  };
}

/** Zugangs-Tokens (2 Stunden) je Firma nur im Speicher */
const tokens = new Map<string, { token: string; expires: number }>();

export function forgetEbayToken(tenantId: string): void {
  tokens.delete(tenantId);
}

/** Zugang einer Firma: aus dem Speicher oder frisch aus dem Erneuerungs-Token */
export async function ebayCallFor(tenantId: string): Promise<EbayCall> {
  const config = ebayConfig();
  const cached = tokens.get(tenantId);
  if (cached && cached.expires > Date.now() + 60_000) return { config, token: cached.token };
  const connection = await withTenant(db, tenantId, (tx) => getMarketplaceConnection(tx, "ebay"));
  if (!connection) throw new EbayAuthError("eBay ist nicht verbunden.");
  try {
    const fresh = await ebayRefresh(config, openRefreshToken(connection, secretKeys()));
    tokens.set(tenantId, {
      token: fresh.accessToken,
      expires: Date.now() + fresh.expiresIn * 1000,
    });
    return { config, token: fresh.accessToken };
  } catch (error) {
    if (error instanceof EbayAuthError)
      await withTenant(db, tenantId, (tx) =>
        recordMarketplaceSync(tx, "ebay", { error: error.message }),
      );
    throw error;
  }
}

/** Fehlermeldung für den Händler */
export function ebayMessage(error: unknown): string {
  if (error instanceof EbayError) return error.message;
  console.error("[ebay]", error instanceof Error ? error.message : error);
  return "eBay ist gerade nicht erreichbar. Bitte später noch einmal versuchen.";
}

/**
 * Nach dem Verbinden: Geschäftsrichtlinien einschalten und den Versandort aus der Firmenadresse
 * anlegen. Fehlt etwas, sagt die Einstellungsseite, was zu tun ist.
 */
export async function setupEbayAccount(tenantId: string): Promise<string | null> {
  const c = await ebayCallFor(tenantId);
  await ebayOptInPolicies(c);
  const { company } = await withTenant(db, tenantId, (tx) => marketplaceContext(tx));
  if (!company.street || !company.postalCode || !company.city || !company.phone)
    return "Für den Versandort bei eBay braucht die Firma Straße, PLZ, Ort und Telefon (Einstellungen → Firma).";
  await ebayEnsureLocation(c, EBAY_LOCATION_KEY, {
    name: company.name || "Lager",
    street: company.street,
    postalCode: company.postalCode,
    city: company.city,
    country: company.country,
    phone: company.phone,
  });
  await withTenant(db, tenantId, (tx) =>
    updateMarketplaceSettings(tx, "ebay", { merchantLocationKey: EBAY_LOCATION_KEY }),
  );
  return null;
}

export async function ebayPoliciesFor(tenantId: string): Promise<EbayPolicies> {
  return ebayPolicies(await ebayCallFor(tenantId));
}

export async function ebayCategoriesFor(tenantId: string, q: string): Promise<EbayCategory[]> {
  return ebayCategorySuggestions(await ebayCallFor(tenantId), q);
}

/** Bild-Adressen im Shop – eBay lädt die Bilder selbst herunter */
function imageUrls(
  slug: string | null,
  images: { basePath: string; widths: number[] }[],
): string[] {
  if (!slug) return [];
  const origin = new URL(shopUrl(slug)).origin;
  return images.map((image) => {
    const sorted = [...image.widths].sort((a, b) => a - b);
    const width = sorted.filter((w) => w <= 1600).pop() ?? sorted[0];
    return `${origin}/media/${image.basePath}-${width}.webp`;
  });
}

export type ListingOutcome = { ok: true; listingId: string } | { ok: false; error: string };

/**
 * Angebot einstellen oder ein aktives aktualisieren: Artikel (Texte, Bilder, Bestand) und
 * Angebot (Preis, Kategorie, Richtlinien) übertragen, beim ersten Mal veröffentlichen.
 */
export async function publishEbayListing(
  tenantId: string,
  variantId: string,
): Promise<ListingOutcome> {
  const data = await withTenant(db, tenantId, async (tx) => ({
    connection: await getMarketplaceConnection(tx, "ebay"),
    listing: await getListing(tx, "ebay", variantId),
    source: await listingSource(tx, variantId),
    context: await marketplaceContext(tx),
  }));
  if (!data.connection) return { ok: false, error: "eBay ist nicht verbunden." };
  if (!data.listing || !data.source)
    return { ok: false, error: "Bitte zuerst Kategorie und Preis speichern." };
  const { listing, source, connection } = data;
  const settings = connection.settings;
  const input = {
    sku: source.sku,
    title: source.title,
    description: source.description,
    ean: source.ean,
    imageUrls: imageUrls(data.context.shopSlug, source.images),
    aspects: listing.aspects,
    quantity: source.onHand,
    price: listing.price ?? source.shopPrice,
    categoryId: listing.categoryId,
    merchantLocationKey: settings.merchantLocationKey ?? "",
    fulfillmentPolicyId: settings.fulfillmentPolicyId ?? "",
    paymentPolicyId: settings.paymentPolicyId ?? "",
    returnPolicyId: settings.returnPolicyId ?? "",
    weight: source.weight,
  };
  const problems = ebayListingProblems(input);
  if (problems.length > 0) return { ok: false, error: problems.join(" ") };

  let offerId = listing.offerId;
  try {
    const c = await ebayCallFor(tenantId);
    await ebayPutInventoryItem(c, input.sku, ebayInventoryItem(input));
    offerId ??= await ebayFindOffer(c, input.sku);
    if (offerId) await ebayUpdateOffer(c, offerId, ebayOffer(input));
    else offerId = await ebayCreateOffer(c, ebayOffer(input));
    // Ein aktives Angebot ändert updateOffer direkt; beendete und neue werden veröffentlicht
    const listingId =
      listing.status === "active" && listing.listingId
        ? listing.listingId
        : await ebayPublishOffer(c, offerId);
    await withTenant(db, tenantId, (tx) =>
      setListingResult(tx, listing.id, {
        status: "active",
        offerId: offerId!,
        listingId,
        quantity: input.quantity,
        price: input.price,
      }),
    );
    return { ok: true, listingId };
  } catch (error) {
    const message = ebayMessage(error);
    await withTenant(db, tenantId, (tx) =>
      setListingResult(tx, listing.id, { status: "error", error: message, offerId }),
    );
    return { ok: false, error: message };
  }
}

/** Angebot bei eBay beenden; der Entwurf bleibt zum erneuten Einstellen */
export async function endEbayListing(tenantId: string, variantId: string): Promise<ListingOutcome> {
  const listing = await withTenant(db, tenantId, (tx) => getListing(tx, "ebay", variantId));
  if (!listing) return { ok: false, error: "Kein eBay-Angebot zu dieser Variante." };
  try {
    if (listing.offerId && listing.status === "active")
      await ebayWithdrawOffer(await ebayCallFor(tenantId), listing.offerId);
    await withTenant(db, tenantId, (tx) => setListingResult(tx, listing.id, { status: "ended" }));
    return { ok: true, listingId: listing.listingId ?? "" };
  } catch (error) {
    return { ok: false, error: ebayMessage(error) };
  }
}

// eBay löscht Bestellungen nicht – ein paar Minuten Überlappung fangen spät geschriebene ab
const ORDER_OVERLAP_MS = 10 * 60 * 1000;

export interface EbaySyncResult {
  pushed: number;
  imported: number;
  cancelled: number;
  reported: number;
  error: string | null;
}

/** Ein Abgleich für eine Firma; Fehler einzelner Teile landen in lastError */
export async function syncEbayTenant(tenantId: string): Promise<EbaySyncResult> {
  const result: EbaySyncResult = { pushed: 0, imported: 0, cancelled: 0, reported: 0, error: null };
  const errors: string[] = [];
  const connection = await withTenant(db, tenantId, (tx) => getMarketplaceConnection(tx, "ebay"));
  if (!connection) return result;
  let c: EbayCall;
  try {
    c = await ebayCallFor(tenantId);
  } catch (error) {
    return { ...result, error: ebayMessage(error) };
  }

  // 1. Bestand und Preis zu eBay
  try {
    const due = await withTenant(db, tenantId, (tx) => listingsToPush(tx, "ebay"));
    for (let i = 0; i < due.length; i += 25) {
      const batch = due.slice(i, i + 25);
      const outcome = await ebayBulkPriceQuantity(c, batch);
      await withTenant(db, tenantId, async (tx) => {
        for (const item of batch) {
          const error = outcome.get(item.sku) ?? null;
          await markListingPushed(
            tx,
            item.id,
            error ? { error } : { quantity: item.quantity, price: item.price },
          );
          if (!error) result.pushed++;
        }
      });
    }
  } catch (error) {
    errors.push(`Bestand: ${ebayMessage(error)}`);
  }

  // 2. Bestellungen von eBay
  const until = new Date();
  try {
    const since = new Date(
      (connection.ordersSyncedAt ?? connection.connectedAt).getTime() - ORDER_OVERLAP_MS,
    );
    const ebayOrders = await ebayOrdersSince(c, since, until);
    let failed = false;
    for (const order of ebayOrders) {
      const state = ebayOrderState(order);
      try {
        if (state === "cancelled") {
          if (
            await withTenant(db, tenantId, (tx) =>
              cancelMarketplaceOrder(tx, tenantId, "ebay", order.orderId),
            )
          )
            result.cancelled++;
        } else if (state === "import") {
          const imported = await withTenant(db, tenantId, (tx) =>
            importMarketplaceOrder(tx, tenantId, "ebay", normalizeEbayOrder(order)),
          );
          if (imported.status === "created") result.imported++;
        }
      } catch (error) {
        failed = true;
        errors.push(
          `Bestellung ${order.orderId}: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
    // Bei einem Fehler nicht weiterrücken – der nächste Lauf versucht dieselben noch einmal
    if (!failed)
      await withTenant(db, tenantId, (tx) =>
        recordMarketplaceSync(tx, "ebay", { error: null, ordersSyncedAt: until }),
      );
  } catch (error) {
    errors.push(`Bestellungen: ${ebayMessage(error)}`);
  }

  // 3. Versand zu eBay
  try {
    const shipments = await withTenant(db, tenantId, (tx) => shipmentsToReport(tx, "ebay"));
    for (const shipment of shipments) {
      try {
        const order = await ebayOrder(c, shipment.channelOrderId);
        const carrierCode = ebayCarrier(shipment.carrier);
        // Teilsendung (L3): nur ihre Positionen; sonst die ganze Bestellung
        const lineItems = shipment.items
          ? marketplaceLines(
              shipment.items,
              (order.lineItems ?? []).map((l) => ({ id: l.lineItemId, sku: l.sku ?? "" })),
            ).map((l) => ({ lineItemId: l.id, quantity: l.quantity }))
          : (order.lineItems ?? []).map((l) => ({
              lineItemId: l.lineItemId,
              quantity: l.quantity ?? 1,
            }));
        await ebayShip(c, shipment.channelOrderId, {
          lineItems,
          carrierCode,
          trackingNumber: carrierCode ? shipment.trackingNumber : null,
          shippedAt: shipment.shippedAt,
        });
        await withTenant(db, tenantId, (tx) =>
          markShipmentReported(tx, shipment.orderId, undefined, shipment.shipmentId),
        );
        result.reported++;
      } catch (error) {
        errors.push(`Versand ${shipmentName(shipment)}: ${ebayMessage(error)}`);
      }
    }
  } catch (error) {
    errors.push(`Versand: ${ebayMessage(error)}`);
  }

  result.error = errors.length > 0 ? errors.join(" · ").slice(0, 1000) : null;
  await withTenant(db, tenantId, (tx) =>
    recordMarketplaceSync(tx, "ebay", { error: result.error }),
  );
  return result;
}

/** Alle verbundenen Firmen (Worker, alle fünf Minuten) */
export async function runEbaySync(): Promise<EbaySyncResult> {
  const total: EbaySyncResult = { pushed: 0, imported: 0, cancelled: 0, reported: 0, error: null };
  if (!ebayConfigured()) return total;
  for (const tenantId of await marketplaceTenants(db, "ebay")) {
    const r = await syncEbayTenant(tenantId);
    total.pushed += r.pushed;
    total.imported += r.imported;
    total.cancelled += r.cancelled;
    total.reported += r.reported;
    if (r.error) console.error(`[ebay] Abgleich ${tenantId}: ${r.error}`);
  }
  return total;
}
