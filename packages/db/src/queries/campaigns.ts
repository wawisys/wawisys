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
import { promotionStates } from "./promotions.js";
import { runSaleIsActive } from "./sales.js";
import type { CampaignBanner } from "../schema/automations.js";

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
  /** „mhd“ = Charge mit MHD, „remnant“ = Restposten, „sale“ = befristeter Rabatt (M19) */
  kind: "mhd" | "remnant" | "sale";
  /** Restposten: Grund, z. B. „seit 143 Tagen kein Verkauf“ (Sprint M15) */
  reason: string | null;
  template: BannerTemplate;
  customImage: StoredPicture | null;
  /** Erstes Produktbild (Vorgabe, wenn kein eigenes Bild) */
  productImage: StoredPicture | null;
  /** Fertiges Banner aus den Medien (Sprint M16): ersetzt das erzeugte, so wie es ist */
  ownBanner: CampaignBanner | null;
  /** Live ab (Wochenplan oder von Hand) */
  liveAt: Date | null;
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
  ownBanner: campaigns.ownBanner,
  liveAt: automationRuns.liveAt,
  images: campaigns.images,
  renderKey: campaigns.renderKey,
  renderedAt: campaigns.renderedAt,
  renderError: campaigns.renderError,
  runStatus: automationRuns.status,
  periodKey: automationRuns.periodKey,
  decision: automationRuns.decision,
  texts: automationRuns.texts,
  batchOfferId: automationRuns.batchOfferId,
  saleId: automationRuns.saleId,
  promotionId: automationRuns.promotionId,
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
  const promotions = await promotionStates(
    tx,
    rows.flatMap((r) => (r.promotionId ? [r.promotionId] : [])),
  );
  const views: CampaignView[] = [];
  for (const r of rows) {
    const d = r.decision;
    if (!d) continue;
    const remnant = r.kind === "remnant";
    // Befristeter Rabatt (M19): Preise stehen seit dem Start fest (in der Entscheidung des Laufs)
    const sale = r.kind === "sale";
    // Rabattaktion (M20): ein Banner für alle Artikel, sichtbar, solange einer davon Bestand hat
    const promotion = r.promotionId ? promotions.get(r.promotionId) : undefined;
    const offer = r.batchOfferId ? await getOffer(tx, r.batchOfferId, today) : null;
    const live =
      r.runStatus === "live" &&
      (remnant
        ? today <= d.lastSaleDay && r.productStock > 0
        : sale
          ? (await runSaleIsActive(tx, r)) && (promotion ? promotion.inStock : r.productStock > 0)
          : !!offer?.active);
    // MHD live: Rabatt von heute zum Preis von heute; vorher wie vorgeschlagen.
    // Restbestand: Bezugspreis bleibt der Tiefstpreis vor der Senkung, Preis ist der von heute.
    const listPrice = remnant || sale ? d.listPrice : live ? r.listPrice : d.listPrice;
    const price = remnant
      ? live
        ? r.listPrice
        : d.offerPrice
      : sale
        ? d.offerPrice
        : offerPrice(listPrice, live ? offer!.percent : d.percent);
    const percent = remnant
      ? remnantPercentOf(listPrice, price)
      : sale
        ? d.percent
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
      ownBanner: r.ownBanner ?? null,
      liveAt: r.liveAt ?? null,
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
        bestBefore: remnant || sale ? null : d.bestBefore,
        saleEndsOn: sale ? (d.endsOn ?? d.lastSaleDay) : null,
        promotion: promotion
          ? { slug: promotion.slug, articles: live ? promotion.articles : (d.articles ?? 0) }
          : null,
      },
      endsOn: live && offer ? offer.endsOn : (d.endsOn ?? d.lastSaleDay),
      unitPrice: formatUnitPrice(price, variantContent(r.contentAmount, r.contentUnit)),
      automationId: r.automationId,
      texts: r.texts ?? standardTexts(r.kind),
      live,
    });
  }
  return views;
}

/**
 * Banner für die Startseite: die laufenden Angebote, MHD vor Restposten (Sprint M15: bis zu zwei
 * je Woche; Sprint M16: mit eigenem Termin auch aus einer anderen Woche)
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
  return mhdFirst((await toViews(tx, rows, today)).filter((v) => v.live));
}

/** Das erste Banner für die Startseite (MHD vor Restposten) */
export async function activeCampaign(tx: Tx, today = berlinToday()): Promise<CampaignView | null> {
  return (await activeCampaigns(tx, today))[0] ?? null;
}

/**
 * Kampagnen für die Reiter „Banner“ und „E-Mail“: alle offenen (geplant, wartend, live), sonst die
 * der jüngsten Woche – MHD zuerst
 */
export async function weekCampaigns(tx: Tx, today = berlinToday()): Promise<CampaignView[]> {
  const open = await query(tx)
    .where(inArray(automationRuns.status, OPEN))
    .orderBy(asc(automationRuns.liveAt))
    .limit(8);
  if (open.length > 0) {
    const views = await toViews(tx, open, today);
    // Live zuerst, dann nach Start; innerhalb gleicher Zeit MHD vor Restposten
    return [...views].sort(
      (a, b) =>
        Number(b.live) - Number(a.live) ||
        (a.liveAt?.getTime() ?? 0) - (b.liveAt?.getTime() ?? 0) ||
        Number(a.kind === "remnant") - Number(b.kind === "remnant"),
    );
  }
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

/**
 * Fertiges Banner aus den Medien (Sprint M16; null = wieder das erzeugte Banner). Geht, solange
 * das Angebot offen ist – auch vor dem Start. Die Datei gehört der Medienbibliothek und bleibt.
 */
export async function setCampaignBanner(
  tx: Tx,
  tenantId: string,
  campaignId: string,
  banner: CampaignBanner | null,
  userId: string | null,
): Promise<void> {
  const [row] = await tx
    .select({
      automationId: automationRuns.automationId,
      runId: automationRuns.id,
      status: automationRuns.status,
    })
    .from(campaigns)
    .innerJoin(automationRuns, eq(automationRuns.id, campaigns.runId))
    .where(eq(campaigns.id, campaignId));
  if (!row) throw new AutomationError("Banner nicht gefunden.");
  if (!OPEN.includes(row.status))
    throw new AutomationError("Das Angebot ist vorbei – das Banner lässt sich nicht mehr ändern.");
  if (banner && !banner.alt.trim())
    throw new AutomationError("Bitte einen Alternativtext angeben: Was steht auf dem Banner?");
  await tx
    .update(campaigns)
    .set({
      ownBanner: banner ? { ...banner, alt: banner.alt.trim().slice(0, 300) } : null,
      updatedAt: sql`now()`,
    })
    .where(eq(campaigns.id, campaignId));
  await automationLogEntry(
    tx,
    tenantId,
    row.automationId,
    banner ? "Banner: fertiges Banner aus den Medien" : "Banner: wieder das erzeugte Banner",
    { runId: row.runId, userId },
  );
}

/** Farben des veröffentlichten Shops für die Bilder (nie der Entwurf) */
export async function bannerColors(
  tx: Tx,
): Promise<{ brand: string; surface: string; shopName: string }> {
  const [shop] = await tx.select({ name: shops.name, theme: shops.themeSettings }).from(shops);
  const theme = resolveTheme(shop?.theme ?? null);
  return { brand: theme.brandColor, surface: theme.surfaceColor, shopName: shop?.name ?? "" };
}

/* Übersicht des KI Automat (Sprint M16): jetzt live, geplant, zuletzt */

export interface OverviewRun {
  run: typeof automationRuns.$inferSelect;
  /** Fertiges Banner, eigenes Bild oder erstes Produktbild */
  picture: StoredPicture | null;
  campaignId: string | null;
  /** Hat das Angebot ein fertiges Banner (Sprint M17: Hinweis in der Kachel) */
  ownBanner: boolean;
}

export interface AutomatOverview {
  live: OverviewRun[];
  planned: OverviewRun[];
  recent: OverviewRun[];
}

const PLANNED: RunStatus[] = ["prepared", "awaiting_approval", "approved"];
const DONE: RunStatus[] = ["ended", "skipped", "stopped", "failed"];

/** `kind` schränkt auf eine Art ein, z. B. „sale“ für die Liste der Rabattaktionen */
export async function automatOverview(
  tx: Tx,
  { recentLimit = 4, kind }: { recentLimit?: number; kind?: CampaignView["kind"] } = {},
): Promise<AutomatOverview> {
  const pick = (statuses: RunStatus[], order: "liveAt" | "updatedAt", limit: number) =>
    tx
      .select({
        run: automationRuns,
        campaignId: campaigns.id,
        ownBanner: campaigns.ownBanner,
        customImage: campaigns.customImage,
        productId: variants.productId,
      })
      .from(automationRuns)
      .leftJoin(campaigns, eq(campaigns.runId, automationRuns.id))
      .leftJoin(stockBatches, eq(stockBatches.id, automationRuns.batchId))
      .leftJoin(
        variants,
        eq(variants.id, sql`coalesce(${stockBatches.variantId}, ${automationRuns.variantId})`),
      )
      .where(
        and(
          inArray(automationRuns.status, statuses),
          kind ? eq(automationRuns.kind, kind) : undefined,
        ),
      )
      .orderBy(
        order === "liveAt" ? asc(automationRuns.liveAt) : desc(automationRuns.updatedAt),
        asc(automationRuns.kind),
      )
      .limit(limit);
  const [live, planned, recent] = [
    await pick(["live"], "liveAt", kind ? 50 : 8),
    await pick(PLANNED, "liveAt", kind ? 50 : 8),
    await pick(DONE, "updatedAt", recentLimit),
  ];
  const productIds = [
    ...new Set([...live, ...planned, ...recent].flatMap((r) => (r.productId ? [r.productId] : []))),
  ];
  const pictures =
    productIds.length > 0
      ? await tx
          .select({
            productId: productImages.productId,
            basePath: productImages.basePath,
            widths: productImages.widths,
            width: productImages.width,
            height: productImages.height,
          })
          .from(productImages)
          .where(inArray(productImages.productId, productIds))
          .orderBy(asc(productImages.position), asc(productImages.createdAt))
      : [];
  const view = (r: (typeof live)[number]): OverviewRun => {
    const product = pictures.find((p) => p.productId === r.productId);
    const own = r.ownBanner ?? r.customImage ?? null;
    return {
      run: r.run,
      campaignId: r.campaignId,
      ownBanner: Boolean(r.ownBanner),
      picture: own
        ? { basePath: own.basePath, widths: own.widths, width: own.width, height: own.height }
        : product
          ? {
              basePath: product.basePath,
              widths: product.widths,
              width: product.width,
              height: product.height,
            }
          : null,
    };
  };
  return { live: live.map(view), planned: planned.map(view), recent: recent.map(view) };
}
