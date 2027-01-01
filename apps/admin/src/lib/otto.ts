import {
  cancelMarketplaceOrder,
  getMarketplaceConnection,
  importMarketplaceOrder,
  listingSource,
  listingsToPush,
  listingsWithTask,
  listListings,
  marketplaceContext,
  marketplaceTenants,
  markListingAccepted,
  markListingPushed,
  markShipmentReported,
  normalizeOttoOrder,
  openRefreshToken,
  OTTO_BATCH,
  OTTO_RETURN_CARRIERS,
  OTTO_URLS,
  OttoAuthError,
  ottoBrands,
  ottoCarrier,
  ottoCategory,
  ottoCategoryNames,
  ottoCreateShipment,
  ottoDeveloperToken,
  OttoError,
  ottoInstallationToken,
  ottoOrder,
  ottoOrdersSince,
  ottoOrderState,
  ottoProductBody,
  ottoProductProblems,
  ottoSearch,
  ottoSetActive,
  ottoSetDelivery,
  ottoSetQuantities,
  ottoShipmentPositions,
  ottoShippingProfiles,
  ottoTaskResult,
  ottoUpdatePrices,
  ottoUploadProducts,
  recordMarketplaceSync,
  setListingResult,
  shipmentName,
  shipmentsToReport,
  updateListingDetails,
  withTenant,
  type MarketplaceSettings,
  type OttoBrand,
  type OttoCall,
  type OttoCategory,
  type OttoCategoryName,
  type OttoConfig,
  type OttoReturnCarrier,
  type OttoShippingProfile,
  type ProductSafetyContact,
} from "@wawisys/db";
import { db } from "./db";
import { env } from "./env";
import { secretKeys } from "./secret-box";
import { shopUrl } from "./urls";

/*
 * OTTO in der Verwaltung (Phase N8–N10, docs/MARKTPLAETZE.md): App installieren und anmelden,
 * Artikel mit Kategorie, Marke, Merkmalen und Produktsicherheit übertragen, alle fünf Minuten
 * abgleichen – Übertragungen prüfen, Bestand und Preis hin, Bestellungen her, Versand mit
 * Retouren-Sendungsnummer hin. Die Aufrufe stehen in packages/db/src/otto.ts.
 */

/** Post-Installation-Redirect: hierher schickt OTTO nach der Installation der App */
export const OTTO_LOGIN_PATH = "/api/otto/anmelden";
/** Authorization Callback mit code */
export const OTTO_REDIRECT_PATH = "/api/otto/verbinden";
/** Cookie für die Anmeldung: zufälliger state und die Firma (CSRF-Schutz, 10 min) */
export const OTTO_STATE_COOKIE = "wws_otto_state";
export const OTTO_COOKIE_PATH = "/api/otto";

export function ottoConfigured(): boolean {
  return Boolean(
    env.OTTO_APP_ID && env.OTTO_CLIENT_ID && env.OTTO_CLIENT_SECRET && env.OTTO_INSTALL_URL,
  );
}

export function ottoConfig(): OttoConfig {
  return {
    appId: env.OTTO_APP_ID ?? "",
    clientId: env.OTTO_CLIENT_ID ?? "",
    clientSecret: env.OTTO_CLIENT_SECRET ?? "",
    redirectUri: `${env.APP_URL}${OTTO_REDIRECT_PATH}`,
    installUrl: env.OTTO_INSTALL_URL ?? `${env.OTTO_TEST_URL ?? OTTO_URLS.production.api}/`,
    urls: env.OTTO_TEST_URL ? { api: env.OTTO_TEST_URL } : OTTO_URLS[env.OTTO_ENVIRONMENT],
  };
}

/* ---------- Zugang ---------- */

/** Entwickler-Token der App und Installations-Tokens je Firma (30 Minuten), nur im Speicher */
let developer: { token: string; expires: number } | null = null;
const tokens = new Map<string, { token: string; expires: number }>();

export function forgetOttoToken(tenantId: string): void {
  tokens.delete(tenantId);
}

async function developerToken(config: OttoConfig): Promise<string> {
  if (developer && developer.expires > Date.now() + 60_000) return developer.token;
  const fresh = await ottoDeveloperToken(config);
  developer = { token: fresh.accessToken, expires: Date.now() + fresh.expiresIn * 1000 };
  return fresh.accessToken;
}

/** Zugang einer Firma: aus dem Speicher oder frisch über die Installations-ID */
export async function ottoCallFor(tenantId: string): Promise<OttoCall> {
  const config = ottoConfig();
  const cached = tokens.get(tenantId);
  if (cached && cached.expires > Date.now() + 60_000) return { config, token: cached.token };
  const connection = await withTenant(db, tenantId, (tx) => getMarketplaceConnection(tx, "otto"));
  if (!connection) throw new OttoAuthError("OTTO ist nicht verbunden.");
  try {
    const fresh = await ottoInstallationToken(
      config,
      await developerToken(config),
      openRefreshToken(connection, secretKeys()),
    );
    tokens.set(tenantId, {
      token: fresh.accessToken,
      expires: Date.now() + fresh.expiresIn * 1000,
    });
    return { config, token: fresh.accessToken };
  } catch (error) {
    if (error instanceof OttoAuthError)
      await withTenant(db, tenantId, (tx) =>
        recordMarketplaceSync(tx, "otto", { error: error.message }),
      );
    throw error;
  }
}

/** Fehlermeldung für den Händler */
export function ottoMessage(error: unknown): string {
  if (error instanceof OttoError) return error.message;
  console.error("[otto]", error instanceof Error ? error.message : error);
  return "OTTO ist gerade nicht erreichbar. Bitte später noch einmal versuchen.";
}

/* ---------- Kategorien, Marken, Versandprofile ---------- */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Kategorien und Marken gelten für alle Händler gleich – einmal am Tag laden */
let categoryNames: { at: number; items: OttoCategoryName[] } | null = null;
let brandList: { at: number; items: OttoBrand[] } | null = null;
const categories = new Map<string, { at: number; value: OttoCategory | null }>();

export async function ottoCategorySearch(tenantId: string, q: string): Promise<OttoCategoryName[]> {
  if (!q.trim()) return [];
  if (!categoryNames || Date.now() - categoryNames.at > DAY_MS)
    categoryNames = { at: Date.now(), items: await ottoCategoryNames(await ottoCallFor(tenantId)) };
  return ottoSearch(categoryNames.items, (c) => c.category, q);
}

export async function ottoBrandSearch(tenantId: string, q: string): Promise<OttoBrand[]> {
  if (!q.trim()) return [];
  if (!brandList || Date.now() - brandList.at > DAY_MS)
    brandList = { at: Date.now(), items: await ottoBrands(await ottoCallFor(tenantId)) };
  return ottoSearch(brandList.items, (b) => b.name, q);
}

export async function ottoCategoryFor(
  tenantId: string,
  category: string,
): Promise<OttoCategory | null> {
  const cached = categories.get(category);
  if (cached && Date.now() - cached.at < DAY_MS) return cached.value;
  const value = await ottoCategory(await ottoCallFor(tenantId), category);
  categories.set(category, { at: Date.now(), value });
  return value;
}

export async function ottoShippingProfilesFor(tenantId: string): Promise<OttoShippingProfile[]> {
  return ottoShippingProfiles(await ottoCallFor(tenantId));
}

/* ---------- Produktsicherheit ---------- */

/** Vorgabe für den Händler (GPSR): aus den Einstellungen, sonst aus dem Firmenprofil */
export async function ottoDistributor(
  tenantId: string,
  settings: MarketplaceSettings,
): Promise<ProductSafetyContact> {
  if (settings.productSafety?.name) return settings.productSafety;
  const { company } = await withTenant(db, tenantId, (tx) => marketplaceContext(tx));
  return {
    name: company.name,
    address: [company.street, `${company.postalCode} ${company.city}`.trim(), company.country]
      .filter(Boolean)
      .join(", "),
    regionCode: company.country,
    email: "",
    url: "",
    phone: company.phone,
    role: "DISTRIBUTOR",
  };
}

/* ---------- Angebote ---------- */

/** Bild-Adressen im Shop als JPG – OTTO nimmt nur JPG und PNG */
function imageUrls(
  slug: string | null,
  images: { basePath: string; widths: number[] }[],
): string[] {
  if (!slug) return [];
  const origin = new URL(shopUrl(slug)).origin;
  return images.slice(0, 10).map((image) => {
    const width = Math.max(...image.widths);
    return `${origin}/media/${image.basePath}-${width}.jpg`;
  });
}

export type OttoOutcome = { ok: true; message: string } | { ok: false; error: string };

/**
 * Alle Varianten eines Artikels mit OTTO-Angebot übertragen (ohne beendete). OTTO prüft danach
 * asynchron; wawisys fragt gleich einmal nach, sonst beim nächsten Abgleich.
 */
export async function publishOttoProduct(
  tenantId: string,
  productId: string,
): Promise<OttoOutcome> {
  const data = await withTenant(db, tenantId, async (tx) => {
    const listings = (await listListings(tx, "otto", { productId })).filter(
      (l) => l.status !== "ended",
    );
    return {
      connection: await getMarketplaceConnection(tx, "otto"),
      context: await marketplaceContext(tx),
      listings,
      sources: await Promise.all(listings.map((l) => listingSource(tx, "otto", l.variantId))),
    };
  });
  if (!data.connection) return { ok: false, error: "OTTO ist nicht verbunden." };
  if (data.listings.length === 0)
    return { ok: false, error: "Bitte zuerst Kategorie und Marke speichern." };
  const settings = data.connection.settings;
  if (!settings.shippingProfileId)
    return {
      ok: false,
      error: "Bitte zuerst unter Einstellungen → Marktplätze das OTTO-Versandprofil wählen.",
    };
  let category: OttoCategory | null;
  try {
    category = await ottoCategoryFor(tenantId, data.listings[0]!.categoryId);
  } catch (error) {
    return { ok: false, error: ottoMessage(error) };
  }
  if (!category)
    return {
      ok: false,
      error: `OTTO kennt die Kategorie „${data.listings[0]!.categoryId}“ nicht.`,
    };
  const distributor = await ottoDistributor(tenantId, settings);

  const bodies: Record<string, unknown>[] = [];
  const problems: string[] = [];
  for (const [index, listing] of data.listings.entries()) {
    const source = data.sources[index];
    if (!source) continue;
    const input = {
      productReference: productId.replace(/-/g, ""),
      sku: source.sku,
      ean: source.ean,
      title: source.title,
      description: source.description,
      category: listing.categoryId,
      brandId: listing.details.brandId ?? "",
      // Optionen der Variante (z. B. Farbe) gehen als Merkmal mit und gelten vor dem Artikel
      attributes: {
        ...listing.aspects,
        ...Object.fromEntries(Object.entries(source.optionValues).map(([k, v]) => [k, [v]])),
      },
      imageUrls: imageUrls(data.context.shopSlug, source.images),
      price: source.price,
      taxRate: source.taxRate,
      distributor,
      manufacturer: listing.details.safety ?? null,
      food: category.food,
      shopUrl: data.context.shopSlug
        ? `${shopUrl(data.context.shopSlug)}/produkt/${source.productSlug}`
        : null,
    };
    const missing = ottoProductProblems(input);
    if (missing.length > 0) {
      const error = missing.join(" ");
      problems.push(`${source.sku}: ${error}`);
      await withTenant(db, tenantId, (tx) =>
        setListingResult(tx, listing.id, { status: "error", error }),
      );
      continue;
    }
    bodies.push(ottoProductBody(input));
  }
  if (problems.length > 0) return { ok: false, error: problems.join(" · ") };

  try {
    const task = await ottoUploadProducts(await ottoCallFor(tenantId), bodies);
    await withTenant(db, tenantId, async (tx) => {
      for (const [index, listing] of data.listings.entries())
        await updateListingDetails(tx, listing.id, {
          taskId: task.id,
          taskPrice: data.sources[index]?.price ?? null,
        });
    });
  } catch (error) {
    const message = ottoMessage(error);
    await withTenant(db, tenantId, async (tx) => {
      for (const listing of data.listings)
        await setListingResult(tx, listing.id, { status: "error", error: message });
    });
    return { ok: false, error: message };
  }
  const checked = await checkOttoTasks(tenantId).catch(() => null);
  return {
    ok: true,
    message:
      checked && checked.pending === 0 && checked.failed === 0
        ? "Von OTTO angenommen. Bestand und Preis gleicht wawisys ab jetzt alle fünf Minuten ab."
        : checked && checked.failed > 0
          ? "OTTO hat nicht alles angenommen – die Gründe stehen an den Varianten."
          : "An OTTO übertragen. OTTO prüft die Daten noch – das Ergebnis steht nach dem nächsten Abgleich hier.",
  };
}

/**
 * Laufende Übertragungen prüfen: Angenommene bekommen Versandprofil und werden aktiv, abgelehnte
 * zeigen den Grund.
 */
export async function checkOttoTasks(
  tenantId: string,
): Promise<{ accepted: number; failed: number; pending: number }> {
  const result = { accepted: 0, failed: 0, pending: 0 };
  const due = await withTenant(db, tenantId, (tx) => listingsWithTask(tx, "otto"));
  if (due.length === 0) return result;
  const c = await ottoCallFor(tenantId);
  const connection = await withTenant(db, tenantId, (tx) => getMarketplaceConnection(tx, "otto"));
  const profile = connection?.settings.shippingProfileId ?? "";
  for (const taskId of new Set(due.map((d) => d.taskId))) {
    const items = due.filter((d) => d.taskId === taskId);
    const task = await ottoTaskResult(c, taskId);
    if (task.state === "pending") {
      result.pending += items.length;
      continue;
    }
    const accepted = items.filter((i) => !task.failed.has(i.sku));
    if (accepted.length > 0) {
      if (profile)
        await ottoSetDelivery(
          c,
          accepted.map((i) => ({ sku: i.sku, shippingProfileId: profile })),
        );
      await ottoSetActive(
        c,
        accepted.map((i) => ({ sku: i.sku, active: true })),
      );
    }
    await withTenant(db, tenantId, async (tx) => {
      const listings = await listListings(tx, "otto");
      for (const item of items) {
        const error = task.failed.get(item.sku);
        if (error) {
          await setListingResult(tx, item.id, { status: "error", error });
          await updateListingDetails(tx, item.id, { taskId: null, taskPrice: null });
          result.failed++;
          continue;
        }
        const listing = listings.find((l) => l.id === item.id);
        await markListingAccepted(tx, item.id, {
          offerId: item.sku,
          listingId: taskId,
          price: item.taskPrice ?? listing?.channelPrice ?? 0,
        });
        result.accepted++;
      }
    });
  }
  return result;
}

/** Variante bei OTTO abschalten (OTTO löscht keine Produkte) bzw. wieder anschalten */
export async function setOttoListingActive(
  tenantId: string,
  variantId: string,
  active: boolean,
): Promise<OttoOutcome> {
  const listing = await withTenant(db, tenantId, async (tx) =>
    (await listListings(tx, "otto")).find((l) => l.variantId === variantId),
  );
  if (!listing) return { ok: false, error: "Kein OTTO-Angebot zu dieser Variante." };
  const offerId = listing.offerId;
  if (active && !offerId)
    return { ok: false, error: "Noch nicht bei OTTO – bitte „Bei OTTO einstellen“ wählen." };
  try {
    if (offerId) await ottoSetActive(await ottoCallFor(tenantId), [{ sku: offerId, active }]);
    await withTenant(db, tenantId, (tx) =>
      active && offerId
        ? markListingAccepted(tx, listing.id, {
            offerId,
            listingId: listing.listingId ?? "",
            price: listing.pushedPrice ?? listing.channelPrice,
          })
        : setListingResult(tx, listing.id, { status: "ended" }),
    );
    return {
      ok: true,
      message: active ? "Bei OTTO wieder angeboten." : "Bei OTTO abgeschaltet.",
    };
  } catch (error) {
    return { ok: false, error: ottoMessage(error) };
  }
}

/* ---------- Abgleich ---------- */

// OTTO nennt das Änderungsdatum; ein paar Minuten Überlappung schaden nicht
const ORDER_OVERLAP_MS = 10 * 60 * 1000;

export interface OttoSyncResult {
  accepted: number;
  pushed: number;
  imported: number;
  cancelled: number;
  reported: number;
  error: string | null;
}

/** Ein Abgleich für eine Firma; Fehler einzelner Teile landen in lastError */
export async function syncOttoTenant(tenantId: string): Promise<OttoSyncResult> {
  const result: OttoSyncResult = {
    accepted: 0,
    pushed: 0,
    imported: 0,
    cancelled: 0,
    reported: 0,
    error: null,
  };
  const errors: string[] = [];
  const connection = await withTenant(db, tenantId, (tx) => getMarketplaceConnection(tx, "otto"));
  if (!connection) return result;
  let c: OttoCall;
  try {
    c = await ottoCallFor(tenantId);
  } catch (error) {
    return { ...result, error: ottoMessage(error) };
  }

  // 1. Übertragungen, die OTTO inzwischen geprüft hat
  try {
    const checked = await checkOttoTasks(tenantId);
    result.accepted = checked.accepted;
  } catch (error) {
    errors.push(`Übertragung: ${ottoMessage(error)}`);
  }

  // 2. Bestand und Preis zu OTTO – bis 200 SKUs je Aufruf
  try {
    const due = await withTenant(db, tenantId, (tx) => listingsToPush(tx, "otto", 1000));
    for (let i = 0; i < due.length; i += OTTO_BATCH) {
      const batch = due.slice(i, i + OTTO_BATCH);
      const failed = await ottoSetQuantities(
        c,
        batch.map((b) => ({ sku: b.offerId, quantity: b.quantity })),
      );
      await ottoUpdatePrices(
        c,
        batch
          .filter((b) => b.price !== b.pushedPrice && !failed.has(b.offerId))
          .map((b) => ({ sku: b.offerId, price: b.price })),
      );
      await withTenant(db, tenantId, async (tx) => {
        for (const item of batch) {
          const error = failed.get(item.offerId);
          await markListingPushed(tx, item.id, error ? { error } : item);
          if (!error) result.pushed++;
        }
      });
    }
  } catch (error) {
    errors.push(`Bestand: ${ottoMessage(error)}`);
  }

  // 3. Bestellungen von OTTO
  try {
    const since = new Date(
      (connection.ordersSyncedAt ?? connection.connectedAt).getTime() - ORDER_OVERLAP_MS,
    );
    const { orders, until } = await ottoOrdersSince(c, since);
    let failed = false;
    for (const order of orders) {
      const state = ottoOrderState(order);
      try {
        if (state === "cancelled") {
          if (
            await withTenant(db, tenantId, (tx) =>
              cancelMarketplaceOrder(tx, tenantId, "otto", order.orderNumber),
            )
          )
            result.cancelled++;
        } else if (state === "import") {
          const imported = await withTenant(db, tenantId, (tx) =>
            importMarketplaceOrder(tx, tenantId, "otto", normalizeOttoOrder(order)),
          );
          if (imported.status === "created") result.imported++;
        }
      } catch (error) {
        failed = true;
        errors.push(
          `Bestellung ${order.orderNumber}: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
    // Bei einem Fehler nicht weiterrücken – der nächste Lauf versucht dieselben noch einmal
    if (!failed)
      await withTenant(db, tenantId, (tx) =>
        recordMarketplaceSync(tx, "otto", { error: null, ordersSyncedAt: until }),
      );
  } catch (error) {
    errors.push(`Bestellungen: ${ottoMessage(error)}`);
  }

  // 4. Versand zu OTTO – mit Sendungsnummer und Retouren-Sendungsnummer
  try {
    const shipments = await withTenant(db, tenantId, (tx) => shipmentsToReport(tx, "otto"));
    const { company } = await withTenant(db, tenantId, (tx) => marketplaceContext(tx));
    for (const shipment of shipments) {
      const label = shipment.shipmentNumber
        ? `Teillieferung ${shipment.shipmentNumber}`
        : "Versand";
      const carrier = ottoCarrier(shipment.carrier);
      const returnCarrier =
        OTTO_RETURN_CARRIERS[shipment.returnCarrier as OttoReturnCarrier] ?? null;
      const missing = !shipment.trackingNumber
        ? "ohne Sendungsnummer"
        : !carrier
          ? "mit einem Versanddienst, den OTTO nicht kennt"
          : !shipment.returnTrackingNumber || !returnCarrier
            ? "ohne Retouren-Sendungsnummer"
            : null;
      try {
        if (missing) {
          await withTenant(db, tenantId, (tx) =>
            markShipmentReported(
              tx,
              shipment.orderId,
              `${label} ${missing} – bitte in OTTO Partner Connect als versendet melden.`,
              shipment.shipmentId,
            ),
          );
          errors.push(
            `Versand ${shipmentName(shipment)}: ${missing} – bitte in OTTO Partner Connect melden`,
          );
          continue;
        }
        const order = await ottoOrder(c, shipment.channelOrderId);
        await ottoCreateShipment(c, {
          carrier: carrier!,
          trackingNumber: shipment.trackingNumber!,
          returnCarrier: returnCarrier!,
          returnTrackingNumber: shipment.returnTrackingNumber!,
          shippedAt: shipment.shippedAt,
          from: { city: company.city, postalCode: company.postalCode, country: company.country },
          positions: ottoShipmentPositions(
            order,
            shipment.items?.map((i) => ({ sku: i.sku, quantity: i.quantity })) ?? null,
          ),
        });
        await withTenant(db, tenantId, (tx) =>
          markShipmentReported(tx, shipment.orderId, undefined, shipment.shipmentId),
        );
        result.reported++;
      } catch (error) {
        errors.push(`Versand ${shipmentName(shipment)}: ${ottoMessage(error)}`);
      }
    }
  } catch (error) {
    errors.push(`Versand: ${ottoMessage(error)}`);
  }

  result.error = errors.length > 0 ? errors.join(" · ").slice(0, 1000) : null;
  await withTenant(db, tenantId, (tx) =>
    recordMarketplaceSync(tx, "otto", { error: result.error }),
  );
  return result;
}

/** Alle verbundenen Firmen (Worker, alle fünf Minuten) */
export async function runOttoSync(): Promise<OttoSyncResult> {
  const total: OttoSyncResult = {
    accepted: 0,
    pushed: 0,
    imported: 0,
    cancelled: 0,
    reported: 0,
    error: null,
  };
  if (!ottoConfigured()) return total;
  for (const tenantId of await marketplaceTenants(db, "otto")) {
    const r = await syncOttoTenant(tenantId);
    total.accepted += r.accepted;
    total.pushed += r.pushed;
    total.imported += r.imported;
    total.cancelled += r.cancelled;
    total.reported += r.reported;
    if (r.error) console.error(`[otto] Abgleich ${tenantId}: ${r.error}`);
  }
  return total;
}
