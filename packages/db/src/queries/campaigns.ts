import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { berlinToday } from "../batch-rules.js";
import {
  BANNER_TEMPLATE_LABELS,
  BANNER_TEMPLATES,
  type BannerContent,
  type BannerFormat,
  type BannerTemplate,
  type OfferTexts,
  type RunStatus,
  standardTexts,
} from "../automation-rules.js";
import { remnantPercentOf } from "../remnant-rules.js";
import { formatUnitPrice, variantContent } from "../catalog-rules.js";
import { offerPrice } from "../offer-rules.js";
import { resolveTheme } from "../theme.js";
import {
  automationRuns,
  campaigns,
  productImages,
  products,
  shops,
  stockBatches,
  stockLevels,
  variants,
} from "../schema/index.js";
import { automationLogEntry, AutomationError } from "./automations.js";
import { getOffer } from "./offers.js";

/*
 * Angebotsbanner (KI Automat Sprint 4): eine Kampagne je Lauf. Im Shop sichtbar, solange der Lauf
 * live ist und sein Angebot läuft; Preis und Rabatt kommen bei jedem Aufruf aus dem Angebot von
 * heute – das Banner ist HTML, nie ein veraltetes Bild. Die Bilder (Mail, Social) rendert der Worker.
 */

export interface StoredPicture {
  basePath: string;
  widths: number[];
  width: number;
  height: number;
}

export interface CampaignView {
  id: string;
  runId: string;
  runStatus: RunStatus;
  periodKey: string;
  /** „mhd“ = Charge mit MHD, „remnant“ = Restposten */
  kind: "mhd" | "remnant";
  /** Restposten: Grund, z. B. „seit 143 Tagen kein Verkauf“ (Sprint M15) */
  reason: string | null;
  template: BannerTemplate;
  customImage: StoredPicture | null;
  /** Erstes Produktbild (Vorgabe, wenn kein eigenes Bild) */
  productImage: StoredPicture | null;
  images: Partial<Record<BannerFormat, { webp: string; jpg: string }>> | null;
  renderKey: string | null;
  renderedAt: Date | null;
  renderError: string | null;
  productSlug: string;
  content: BannerContent;
  /** Letzter Verkaufstag des Angebots */
  endsOn: string;
  /** Grundpreis zum Angebotspreis, z. B. „12,20 € / 1 kg“; null ohne Inhalt */
  unitPrice: string | null;
  automationId: string;
  /** Texte des Laufs mit Platzhaltern (Betreff, Vorschautext, Mailtext …) */
  texts: OfferTexts;
  /** Läuft das Banner gerade im Shop? */
  live: boolean;
}

/** Läufe, deren Banner noch gebraucht wird (Vorschau, Freigabe, live) */
const OPEN: RunStatus[] = ["prepared", "awaiting_approval", "approved", "live"];

const select = {
  id: campaigns.id,
  runId: campaigns.runId,
  template: campaigns.template,
  customImage: campaigns.customImage,
  images: campaigns.images,
  renderKey: campaigns.renderKey,
  renderedAt: campaigns.renderedAt,
  renderError: campaigns.renderError,
  runStatus: automationRuns.status,
  periodKey: automationRuns.periodKey,
  decision: automationRuns.decision,
  texts: automationRuns.texts,
  batchOfferId: automationRuns.batchOfferId,
  kind: automationRuns.kind,
  /** Restbestand: Bestand aller Varianten des Artikels */
  productStock: sql<number>`coalesce((select sum(greatest(s.on_hand, 0)) from ${stockLevels} s
    join ${variants} v2 on v2.id = s.variant_id where v2.product_id = ${products.id}), 0)::int`,
  productId: products.id,
  productTitle: products.title,
  productSlug: products.slug,
  listPrice: variants.priceGross,
  contentAmount: variants.contentAmount,
  contentUnit: variants.contentUnit,
  automationId: automationRuns.automationId,
};

function query(tx: Tx) {
  return (
    tx
      .select(select)
      .from(campaigns)
      .innerJoin(automationRuns, eq(automationRuns.id, campaigns.runId))
      .leftJoin(stockBatches, eq(stockBatches.id, automationRuns.batchId))
      // MHD: Variante der Charge; Restbestand: die Variante des Laufs
      .innerJoin(
        variants,
        eq(variants.id, sql`coalesce(${stockBatches.variantId}, ${automationRuns.variantId})`),
      )
      .innerJoin(products, eq(products.id, variants.productId))
  );
}

async function toViews(
  tx: Tx,
  rows: Awaited<ReturnType<ReturnType<typeof query>["where"]>>,
  today: string,
): Promise<CampaignView[]> {
  if (rows.length === 0) return [];
  const pictures = await tx
    .select({
      productId: productImages.productId,
      basePath: productImages.basePath,
      widths: productImages.widths,
      width: productImages.width,
      height: productImages.height,
    })
    .from(productImages)
    .where(
      inArray(
        productImages.productId,
        rows.map((r) => r.productId),
      ),
    )
    .orderBy(asc(productImages.position), asc(productImages.createdAt));
  const views: CampaignView[] = [];
  for (const r of rows) {
    const d = r.decision;
    if (!d) continue;
    const remnant = r.kind === "remnant";
    const offer = r.batchOfferId ? await getOffer(tx, r.batchOfferId, today) : null;
    const live =
      r.runStatus === "live" &&
      (remnant ? today <= d.lastSaleDay && r.productStock > 0 : !!offer?.active);
    // MHD live: Rabatt von heute zum Preis von heute; vorher wie vorgeschlagen.
    // Restbestand: Bezugspreis bleibt der Tiefstpreis vor der Senkung, Preis ist der von heute.
    const listPrice = remnant ? d.listPrice : live ? r.listPrice : d.listPrice;
    const price = remnant
      ? live
        ? r.listPrice
        : d.offerPrice
      : offerPrice(listPrice, live ? offer!.percent : d.percent);
    const percent = remnant
      ? remnantPercentOf(listPrice, price)
      : live
        ? offer!.percent
        : d.percent;
    const picture = pictures.find((p) => p.productId === r.productId);
    views.push({
      id: r.id,
      runId: r.runId,
      runStatus: r.runStatus,
      periodKey: r.periodKey,
      kind: r.kind,
      reason: d.reason ?? null,
      template: r.template,
      customImage: r.customImage ?? null,
      productImage: picture
        ? {
            basePath: picture.basePath,
            widths: picture.widths,
            width: picture.width,
            height: picture.height,
          }
        : null,
      images: r.images ?? null,
      renderKey: r.renderKey,
      renderedAt: r.renderedAt,
      renderError: r.renderError,
      productSlug: r.productSlug,
      content: {
        productTitle: d.productTitle,
        bannerTitle: r.texts?.bannerTitle ?? "{artikel} jetzt günstiger",
        percent,
        listPrice,
        offerPrice: price,
        bestBefore: remnant ? null : d.bestBefore,
      },
      endsOn: live && offer ? offer.endsOn : d.lastSaleDay,
      unitPrice: formatUnitPrice(price, variantContent(r.contentAmount, r.contentUnit)),
      automationId: r.automationId,
      texts: r.texts ?? standardTexts(r.kind),
      live,
    });
  }
  return views;
}

/**
 * Banner für die Startseite: die laufenden Angebote der jüngsten Woche, MHD vor Restposten
 * (Sprint M15: bis zu zwei je Woche)
 */
export async function activeCampaigns(tx: Tx, today = berlinToday()): Promise<CampaignView[]> {
  // Nur sichtbare Artikel (aktiv, nicht nur für Mitglieder – das Banner sieht jeder)
  const rows = await query(tx)
    .where(
      and(
        eq(automationRuns.status, "live"),
        eq(products.active, true),
        eq(products.membersOnly, false),
      ),
    )
    .orderBy(desc(automationRuns.createdAt))
    .limit(4);
  const live = (await toViews(tx, rows, today)).filter((v) => v.live);
  const week = live[0]?.periodKey;
  return mhdFirst(live.filter((v) => v.periodKey === week));
}

/** Das erste Banner für die Startseite (MHD vor Restposten) */
export async function activeCampaign(tx: Tx, today = berlinToday()): Promise<CampaignView | null> {
  return (await activeCampaigns(tx, today))[0] ?? null;
}

/** Kampagnen der jüngsten Woche, MHD zuerst (Reiter „Banner“ und „E-Mail“) */
export async function weekCampaigns(tx: Tx, today = berlinToday()): Promise<CampaignView[]> {
  const rows = await query(tx).orderBy(desc(automationRuns.createdAt)).limit(2);
  const views = await toViews(tx, rows, today);
  const week = views[0]?.periodKey;
  return mhdFirst(views.filter((v) => v.periodKey === week));
}

/** Kampagne der jüngsten Woche – das MHD-Angebot, sonst der Restposten */
export async function latestCampaign(tx: Tx, today = berlinToday()): Promise<CampaignView | null> {
  return (await weekCampaigns(tx, today))[0] ?? null;
}

/** Weitere laufende Angebote derselben Woche (eine gemeinsame Angebotsmail, Sprint M15) */
export async function weekCompanions(
  tx: Tx,
  campaign: Pick<CampaignView, "id" | "automationId" | "periodKey">,
  today = berlinToday(),
): Promise<CampaignView[]> {
  const rows = await query(tx).where(
    and(
      eq(automationRuns.automationId, campaign.automationId),
      eq(automationRuns.periodKey, campaign.periodKey),
      ne(campaigns.id, campaign.id),
      eq(automationRuns.status, "live"),
    ),
  );
  return mhdFirst((await toViews(tx, rows, today)).filter((v) => v.live));
}

const mhdFirst = (views: CampaignView[]) =>
  [...views].sort((a, b) => Number(a.kind === "remnant") - Number(b.kind === "remnant"));

/** Kampagne eines Laufs (Vorschau in der Karte des Laufs) */
export async function campaignForRun(
  tx: Tx,
  runId: string,
  today = berlinToday(),
): Promise<CampaignView | null> {
  const rows = await query(tx).where(eq(campaigns.runId, runId));
  return (await toViews(tx, rows, today))[0] ?? null;
}

/** Kampagne nach ihrer ID (Versand der Angebotsmail) */
export async function campaignById(
  tx: Tx,
  id: string,
  today = berlinToday(),
): Promise<CampaignView | null> {
  const rows = await query(tx).where(eq(campaigns.id, id));
  return (await toViews(tx, rows, today))[0] ?? null;
}

/** Kampagnen, deren Bilder der Worker aktuell halten muss */
export async function openCampaigns(tx: Tx, today = berlinToday()): Promise<CampaignView[]> {
  const rows = await query(tx).where(inArray(automationRuns.status, OPEN));
  return toViews(tx, rows, today);
}

/** Gerenderte Bilder speichern (oder den Fehler, dann bleibt es beim alten Stand) */
export async function saveCampaignImages(
  tx: Tx,
  id: string,
  result:
    | { images: Partial<Record<BannerFormat, { webp: string; jpg: string }>>; renderKey: string }
    | { error: string },
): Promise<void> {
  await tx
    .update(campaigns)
    .set(
      "error" in result
        ? { renderError: result.error.slice(0, 500), updatedAt: sql`now()` }
        : {
            images: result.images,
            renderKey: result.renderKey,
            renderedAt: sql`now()`,
            renderError: null,
            updatedAt: sql`now()`,
          },
    )
    .where(eq(campaigns.id, id));
}

async function automationOf(tx: Tx, campaignId: string) {
  const [row] = await tx
    .select({ automationId: automationRuns.automationId, runId: automationRuns.id })
    .from(campaigns)
    .innerJoin(automationRuns, eq(automationRuns.id, campaigns.runId))
    .where(eq(campaigns.id, campaignId));
  if (!row) throw new AutomationError("Banner nicht gefunden.");
  return row;
}

/** Vorlage ändern (Reiter „Banner“); steht im Protokoll */
export async function setCampaignTemplate(
  tx: Tx,
  tenantId: string,
  campaignId: string,
  template: BannerTemplate,
  userId: string | null,
): Promise<void> {
  if (!BANNER_TEMPLATES.includes(template)) throw new AutomationError("Vorlage unbekannt.");
  const owner = await automationOf(tx, campaignId);
  await tx
    .update(campaigns)
    .set({ template, updatedAt: sql`now()` })
    .where(and(eq(campaigns.id, campaignId)));
  await automationLogEntry(
    tx,
    tenantId,
    owner.automationId,
    `Banner: Vorlage „${BANNER_TEMPLATE_LABELS[template]}“`,
    { runId: owner.runId, userId },
  );
}

/** Eigenes Bild statt Produktfoto (null = wieder das Produktfoto); steht im Protokoll */
export async function setCampaignImage(
  tx: Tx,
  tenantId: string,
  campaignId: string,
  image: StoredPicture | null,
  userId: string | null,
): Promise<StoredPicture | null> {
  const owner = await automationOf(tx, campaignId);
  const [before] = await tx
    .select({ customImage: campaigns.customImage })
    .from(campaigns)
    .where(eq(campaigns.id, campaignId));
  await tx
    .update(campaigns)
    .set({ customImage: image, updatedAt: sql`now()` })
    .where(eq(campaigns.id, campaignId));
  await automationLogEntry(
    tx,
    tenantId,
    owner.automationId,
    image ? "Banner: eigenes Bild hochgeladen" : "Banner: wieder mit dem Produktfoto",
    { runId: owner.runId, userId },
  );
  // Das alte Bild gibt die Aufruferin frei (Dateien liegen außerhalb der Datenbank)
  return before?.customImage ?? null;
}

/** Farben des veröffentlichten Shops für die Bilder (nie der Entwurf) */
export async function bannerColors(
  tx: Tx,
): Promise<{ brand: string; surface: string; shopName: string }> {
  const [shop] = await tx.select({ name: shops.name, theme: shops.themeSettings }).from(shops);
  const theme = resolveTheme(shop?.theme ?? null);
  return { brand: theme.brandColor, surface: theme.surfaceColor, shopName: shop?.name ?? "" };
}
