import {
  AMAZON_URLS,
  AmazonAuthError,
  amazonCarrier,
  amazonConfirmShipment,
  amazonDeleteListing,
  AmazonError,
  amazonOfferBody,
  amazonOrder,
  amazonOrdersSince,
  amazonOrderState,
  amazonPatchListing,
  amazonPriceQuantityPatch,
  amazonProduct,
  amazonProductsByEan,
  amazonPutListing,
  amazonRefresh,
  amazonSubmissionError,
  cancelMarketplaceOrder,
  getListing,
  getMarketplaceConnection,
  importMarketplaceOrder,
  isAsin,
  listingSource,
  listingsToPush,
  marketplaceTenants,
  markListingPushed,
  markShipmentReported,
  marketplaceLines,
  shipmentName,
  normalizeAmazonOrder,
  openRefreshToken,
  recordMarketplaceSync,
  setListingResult,
  shipmentsToReport,
  withTenant,
  type AmazonCall,
  type AmazonConfig,
  type AmazonProduct,
} from "@wawisys/db";
import { db } from "./db";
import { env } from "./env";
import { secretKeys } from "./secret-box";

/*
 * Amazon in der Verwaltung (Phase N5–N7, docs/MARKTPLAETZE.md): verbinden, Angebote auf
 * vorhandene Amazon-Produkte (per EAN), alle fünf Minuten abgleichen – Bestand und Preis hin,
 * Bestellungen her, Versand mit Sendungsnummer hin. Die Aufrufe stehen in packages/db/src/amazon.ts.
 */

/** Anmelde-Adresse: hierher schickt Amazon den Händler nach der Zustimmung */
export const AMAZON_LOGIN_PATH = "/api/amazon/anmelden";
/** Rücksprung-Adresse mit spapi_oauth_code */
export const AMAZON_REDIRECT_PATH = "/api/amazon/verbinden";
/** Cookie für die Freigabe: zufälliger state und die Firma (CSRF-Schutz, 10 min) */
export const AMAZON_STATE_COOKIE = "wws_amazon_state";
export const AMAZON_COOKIE_PATH = "/api/amazon";

export function amazonConfigured(): boolean {
  return Boolean(env.AMAZON_APP_ID && env.AMAZON_CLIENT_ID && env.AMAZON_CLIENT_SECRET);
}

export function amazonConfig(): AmazonConfig {
  return {
    appId: env.AMAZON_APP_ID ?? "",
    clientId: env.AMAZON_CLIENT_ID ?? "",
    clientSecret: env.AMAZON_CLIENT_SECRET ?? "",
    redirectUri: `${env.APP_URL}${AMAZON_REDIRECT_PATH}`,
    draft: env.AMAZON_APP_DRAFT,
    urls: env.AMAZON_TEST_URL
      ? { api: env.AMAZON_TEST_URL, token: env.AMAZON_TEST_URL, consent: env.AMAZON_TEST_URL }
      : AMAZON_URLS,
  };
}

/** Zugangs-Tokens (1 Stunde) je Firma nur im Speicher */
const tokens = new Map<string, { token: string; expires: number }>();

export function forgetAmazonToken(tenantId: string): void {
  tokens.delete(tenantId);
}

export interface AmazonAccess {
  call: AmazonCall;
  /** Selling-Partner-ID – Teil der Adresse jedes Angebots */
  sellerId: string;
}

/** Zugang einer Firma: aus dem Speicher oder frisch aus dem Erneuerungs-Token */
export async function amazonAccessFor(tenantId: string): Promise<AmazonAccess> {
  const config = amazonConfig();
  const connection = await withTenant(db, tenantId, (tx) => getMarketplaceConnection(tx, "amazon"));
  if (!connection) throw new AmazonAuthError("Amazon ist nicht verbunden.");
  const sellerId = connection.accountId;
  const cached = tokens.get(tenantId);
  if (cached && cached.expires > Date.now() + 60_000)
    return { call: { config, token: cached.token }, sellerId };
  try {
    const fresh = await amazonRefresh(config, openRefreshToken(connection, secretKeys()));
    tokens.set(tenantId, {
      token: fresh.accessToken,
      expires: Date.now() + fresh.expiresIn * 1000,
    });
    return { call: { config, token: fresh.accessToken }, sellerId };
  } catch (error) {
    if (error instanceof AmazonAuthError)
      await withTenant(db, tenantId, (tx) =>
        recordMarketplaceSync(tx, "amazon", { error: error.message }),
      );
    throw error;
  }
}

/** Fehlermeldung für den Händler */
export function amazonMessage(error: unknown): string {
  if (error instanceof AmazonError) return error.message;
  console.error("[amazon]", error instanceof Error ? error.message : error);
  return "Amazon ist gerade nicht erreichbar. Bitte später noch einmal versuchen.";
}

/** Produkte bei Amazon.de zur EAN der Variante */
export async function amazonProductsFor(tenantId: string, ean: string): Promise<AmazonProduct[]> {
  return amazonProductsByEan((await amazonAccessFor(tenantId)).call, ean);
}

export async function amazonProductFor(
  tenantId: string,
  asin: string,
): Promise<AmazonProduct | null> {
  return amazonProduct((await amazonAccessFor(tenantId)).call, asin);
}

export type ListingOutcome = { ok: true; asin: string } | { ok: false; error: string };

/**
 * Angebot bei Amazon einstellen oder ganz neu übertragen (Preis, Bestand, Zustand neu). Amazon
 * prüft danach noch einmal in Ruhe – Fehler von dort zeigt Seller Central.
 */
export async function publishAmazonListing(
  tenantId: string,
  variantId: string,
): Promise<ListingOutcome> {
  const data = await withTenant(db, tenantId, async (tx) => ({
    listing: await getListing(tx, "amazon", variantId),
    source: await listingSource(tx, variantId),
  }));
  if (!data.listing || !data.source || !isAsin(data.listing.categoryId))
    return { ok: false, error: "Bitte zuerst das Amazon-Produkt (ASIN) speichern." };
  const { listing, source } = data;
  const price = listing.price ?? source.shopPrice;
  try {
    const access = await amazonAccessFor(tenantId);
    const submission = await amazonPutListing(
      access.call,
      access.sellerId,
      source.sku,
      amazonOfferBody({ asin: listing.categoryId, price, quantity: source.onHand }),
    );
    const problem = amazonSubmissionError(submission);
    if (problem) {
      await withTenant(db, tenantId, (tx) =>
        setListingResult(tx, listing.id, { status: "error", error: problem }),
      );
      return { ok: false, error: problem };
    }
    await withTenant(db, tenantId, (tx) =>
      setListingResult(tx, listing.id, {
        status: "active",
        offerId: source.sku,
        listingId: listing.categoryId,
        quantity: source.onHand,
        price,
      }),
    );
    return { ok: true, asin: listing.categoryId };
  } catch (error) {
    const message = amazonMessage(error);
    await withTenant(db, tenantId, (tx) =>
      setListingResult(tx, listing.id, { status: "error", error: message }),
    );
    return { ok: false, error: message };
  }
}

/** Angebot bei Amazon löschen; der Entwurf bleibt zum erneuten Einstellen */
export async function endAmazonListing(
  tenantId: string,
  variantId: string,
): Promise<ListingOutcome> {
  const data = await withTenant(db, tenantId, async (tx) => ({
    listing: await getListing(tx, "amazon", variantId),
    source: await listingSource(tx, variantId),
  }));
  if (!data.listing || !data.source)
    return { ok: false, error: "Kein Amazon-Angebot zu dieser Variante." };
  try {
    if (data.listing.offerId) {
      const access = await amazonAccessFor(tenantId);
      await amazonDeleteListing(access.call, access.sellerId, data.listing.offerId);
    }
    await withTenant(db, tenantId, (tx) =>
      setListingResult(tx, data.listing!.id, { status: "ended" }),
    );
    return { ok: true, asin: data.listing.categoryId };
  } catch (error) {
    return { ok: false, error: amazonMessage(error) };
  }
}

// Amazon nennt, bis wann die Liste vollständig ist; ein paar Minuten Überlappung schaden nicht
const ORDER_OVERLAP_MS = 10 * 60 * 1000;
// Listings Items: 5 Aufrufe je Sekunde – etwas Abstand hält uns darunter
const LISTING_PAUSE_MS = 250;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface AmazonSyncResult {
  pushed: number;
  imported: number;
  cancelled: number;
  reported: number;
  error: string | null;
}

/** Ein Abgleich für eine Firma; Fehler einzelner Teile landen in lastError */
export async function syncAmazonTenant(tenantId: string): Promise<AmazonSyncResult> {
  const result: AmazonSyncResult = {
    pushed: 0,
    imported: 0,
    cancelled: 0,
    reported: 0,
    error: null,
  };
  const errors: string[] = [];
  const connection = await withTenant(db, tenantId, (tx) => getMarketplaceConnection(tx, "amazon"));
  if (!connection) return result;
  let access: AmazonAccess;
  try {
    access = await amazonAccessFor(tenantId);
  } catch (error) {
    return { ...result, error: amazonMessage(error) };
  }
  const c = access.call;

  // 1. Bestand und Preis zu Amazon – je Angebot ein Aufruf
  try {
    const due = await withTenant(db, tenantId, (tx) => listingsToPush(tx, "amazon", 200));
    for (const item of due) {
      let error: string | null;
      try {
        error = amazonSubmissionError(
          await amazonPatchListing(
            c,
            access.sellerId,
            item.offerId,
            amazonPriceQuantityPatch(item),
          ),
        );
      } catch (e) {
        if (e instanceof AmazonAuthError || (e instanceof AmazonError && e.status === 429)) throw e;
        error = amazonMessage(e);
      }
      await withTenant(db, tenantId, (tx) =>
        markListingPushed(tx, item.id, error ? { error } : item),
      );
      if (!error) result.pushed++;
      await pause(LISTING_PAUSE_MS);
    }
  } catch (error) {
    errors.push(`Bestand: ${amazonMessage(error)}`);
  }

  // 2. Bestellungen von Amazon
  try {
    const since = new Date(
      (connection.ordersSyncedAt ?? connection.connectedAt).getTime() - ORDER_OVERLAP_MS,
    );
    const { orders, until } = await amazonOrdersSince(c, since);
    let failed = false;
    for (const order of orders) {
      const state = amazonOrderState(order);
      try {
        if (state === "cancelled") {
          if (
            await withTenant(db, tenantId, (tx) =>
              cancelMarketplaceOrder(tx, tenantId, "amazon", order.orderId),
            )
          )
            result.cancelled++;
        } else if (state === "import") {
          const imported = await withTenant(db, tenantId, (tx) =>
            importMarketplaceOrder(tx, tenantId, "amazon", normalizeAmazonOrder(order)),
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
        recordMarketplaceSync(tx, "amazon", { error: null, ordersSyncedAt: until }),
      );
  } catch (error) {
    errors.push(`Bestellungen: ${amazonMessage(error)}`);
  }

  // 3. Versand zu Amazon – Amazon verlangt eine Sendungsnummer
  try {
    const shipments = await withTenant(db, tenantId, (tx) => shipmentsToReport(tx, "amazon"));
    for (const shipment of shipments) {
      try {
        if (!shipment.trackingNumber) {
          await withTenant(db, tenantId, (tx) =>
            markShipmentReported(
              tx,
              shipment.orderId,
              `${shipment.shipmentNumber ? `Teillieferung ${shipment.shipmentNumber}` : "Versand"} ohne Sendungsnummer – bitte in Seller Central als versendet bestätigen.`,
              shipment.shipmentId,
            ),
          );
          errors.push(
            `Versand ${shipmentName(shipment)}: ohne Sendungsnummer – bitte in Seller Central bestätigen`,
          );
          continue;
        }
        const order = await amazonOrder(c, shipment.channelOrderId);
        const carrier = amazonCarrier(shipment.carrier);
        // Teilsendung (L3): nur ihre Positionen, je Paket eine eigene Referenz
        const items = shipment.items
          ? marketplaceLines(
              shipment.items,
              (order.orderItems ?? []).map((i) => ({
                id: i.orderItemId,
                sku: i.product?.sellerSku ?? "",
              })),
            ).map((l) => ({ orderItemId: l.id, quantity: l.quantity }))
          : (order.orderItems ?? []).map((i) => ({
              orderItemId: i.orderItemId,
              quantity: Math.max(1, i.quantityOrdered ?? 1),
            }));
        await amazonConfirmShipment(c, shipment.channelOrderId, {
          items,
          packageReferenceId: String(shipment.shipmentNumber ?? 1),
          carrierCode: carrier.code,
          carrierName: carrier.name,
          trackingNumber: shipment.trackingNumber,
          shippedAt: shipment.shippedAt,
        });
        await withTenant(db, tenantId, (tx) =>
          markShipmentReported(tx, shipment.orderId, undefined, shipment.shipmentId),
        );
        result.reported++;
      } catch (error) {
        errors.push(`Versand ${shipmentName(shipment)}: ${amazonMessage(error)}`);
      }
    }
  } catch (error) {
    errors.push(`Versand: ${amazonMessage(error)}`);
  }

  result.error = errors.length > 0 ? errors.join(" · ").slice(0, 1000) : null;
  await withTenant(db, tenantId, (tx) =>
    recordMarketplaceSync(tx, "amazon", { error: result.error }),
  );
  return result;
}

/** Alle verbundenen Firmen (Worker, alle fünf Minuten) */
export async function runAmazonSync(): Promise<AmazonSyncResult> {
  const total: AmazonSyncResult = {
    pushed: 0,
    imported: 0,
    cancelled: 0,
    reported: 0,
    error: null,
  };
  if (!amazonConfigured()) return total;
  for (const tenantId of await marketplaceTenants(db, "amazon")) {
    const r = await syncAmazonTenant(tenantId);
    total.pushed += r.pushed;
    total.imported += r.imported;
    total.cancelled += r.cancelled;
    total.reported += r.reported;
    if (r.error) console.error(`[amazon] Abgleich ${tenantId}: ${r.error}`);
  }
  return total;
}
