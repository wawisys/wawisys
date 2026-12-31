import { asc, desc, eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  automationRuns,
  campaigns as offerCampaigns,
  contentPages,
  mediaAssets,
  newsletterCampaigns,
  productImages,
  products,
  shops,
  themeVersions,
  type MediaAsset,
} from "../schema/index.js";

/*
 * Medienverwaltung (Phase W): Wo wird ein hochgeladenes Bild verwendet? Die Bilder der Firma liegen
 * ohne eigene Tabelle im Speicher (`tenants/<id>/theme/…`, `…/content/…`); verwiesen wird auf sie
 * über ihren Pfad im Design (veröffentlicht, Entwurf, Versionen), in Seiten und Blogbeiträgen
 * (Text und Titelbild) und in Newslettern (verschickte Mails zeigen sie weiter). Gesucht wird der
 * Pfad als Text – so zählt jede Stelle, auch künftige Felder im Design.
 */

export interface MediaUse {
  /** Wo, für Menschen: „Shop (veröffentlicht)“, „Seite „Über uns““ … */
  label: string;
  /** Wohin der Admin verlinkt, falls es eine Seite dafür gibt */
  href: string | null;
}

interface Source {
  text: string;
  use: MediaUse;
}

async function sources(tx: Tx, shopId: string): Promise<Source[]> {
  const [shop] = await tx
    .select({ live: shops.themeSettings, draft: shops.themeDraft })
    .from(shops)
    .where(eq(shops.id, shopId));
  const versions = await tx
    .select({ theme: themeVersions.theme, publishedAt: themeVersions.publishedAt })
    .from(themeVersions)
    .where(eq(themeVersions.shopId, shopId))
    .orderBy(desc(themeVersions.publishedAt));
  const pages = await tx
    .select({
      id: contentPages.id,
      kind: contentPages.kind,
      title: contentPages.title,
      body: contentPages.body,
      excerpt: contentPages.excerpt,
      coverPath: contentPages.coverPath,
    })
    .from(contentPages);
  const campaigns = await tx
    .select({
      id: newsletterCampaigns.id,
      subject: newsletterCampaigns.subject,
      body: newsletterCampaigns.body,
      ctaHref: newsletterCampaigns.ctaHref,
    })
    .from(newsletterCampaigns);
  // Fertige Angebotsbanner des KI Automat (Sprint M16)
  const banners = await tx
    .select({
      banner: offerCampaigns.ownBanner,
      periodKey: automationRuns.periodKey,
      title: sql<string | null>`${automationRuns.decision}->>'productTitle'`,
    })
    .from(offerCampaigns)
    .innerJoin(automationRuns, eq(automationRuns.id, offerCampaigns.runId))
    .where(sql`${offerCampaigns.ownBanner} is not null`);

  const design = "/einstellungen/shop";
  const result: Source[] = [];
  if (shop?.live) {
    result.push({
      text: JSON.stringify(shop.live),
      use: { label: "Shop (veröffentlicht)", href: design },
    });
  }
  if (shop?.draft) {
    result.push({ text: JSON.stringify(shop.draft), use: { label: "Entwurf", href: design } });
  }
  for (const v of versions) {
    result.push({
      text: JSON.stringify(v.theme),
      use: {
        label: `Frühere Version vom ${v.publishedAt.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}`,
        href: design,
      },
    });
  }
  for (const p of pages) {
    result.push({
      text: [p.body, p.excerpt, p.coverPath ?? ""].join("\n"),
      use: {
        label: `${p.kind === "post" ? "Beitrag" : "Seite"} „${p.title}“`,
        href: `/inhalte/${p.id}`,
      },
    });
  }
  for (const c of campaigns) {
    result.push({
      text: [c.body, c.ctaHref].join("\n"),
      use: {
        label: `Newsletter „${c.subject || "ohne Betreff"}“`,
        href: `/kunden/newsletter/versand/${c.id}`,
      },
    });
  }
  for (const b of banners) {
    result.push({
      text: JSON.stringify(b.banner),
      use: {
        label: `Angebotsbanner „${b.title ?? "KI Automat"}“ (${b.periodKey})`,
        href: "/automat/banner",
      },
    });
  }
  return result;
}

/**
 * Verwendungen je Bild. `basePaths` sind die Pfade ohne Breite und Endung
 * (`tenants/<id>/theme/<hex>`); ein Bild ohne Eintrag wird nirgends verwendet.
 * Der Pfad wird mit dem folgenden „-“ gesucht, damit `…/ab12` nicht in `…/ab123` passt.
 */
export async function mediaUsage(
  tx: Tx,
  shopId: string,
  basePaths: readonly string[],
): Promise<Map<string, MediaUse[]>> {
  const usage = new Map<string, MediaUse[]>();
  if (basePaths.length === 0) return usage;
  const all = await sources(tx, shopId);
  for (const basePath of basePaths) {
    const needles = [`${basePath}-`, `${basePath}"`];
    const uses = all.filter((s) => needles.some((n) => s.text.includes(n))).map((s) => s.use);
    if (uses.length > 0) usage.set(basePath, uses);
  }
  return usage;
}

/* ---- Medienbibliothek: Name, Alt-Text und Maße hochgeladener Bilder ---- */

export interface NewMediaAsset {
  basePath: string;
  name: string;
  widths: number[];
  width: number;
  height: number;
}

/** Nach dem Hochladen festhalten (doppelter Pfad: bleibt beim ersten Eintrag) */
export async function recordMediaAsset(
  tx: Tx,
  tenantId: string,
  asset: NewMediaAsset,
): Promise<void> {
  await tx
    .insert(mediaAssets)
    .values({ ...asset, tenantId })
    .onConflictDoNothing();
}

export async function listMediaAssets(tx: Tx): Promise<MediaAsset[]> {
  return tx.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt));
}

/** Alt-Text setzen – auch für ältere Bilder, die noch keine Zeile haben */
export async function setMediaAlt(
  tx: Tx,
  tenantId: string,
  basePath: string,
  alt: string,
): Promise<void> {
  await tx
    .insert(mediaAssets)
    .values({ basePath, alt, tenantId })
    .onConflictDoUpdate({ target: [mediaAssets.tenantId, mediaAssets.basePath], set: { alt } });
}

export async function forgetMediaAsset(tx: Tx, basePath: string): Promise<void> {
  await tx.delete(mediaAssets).where(eq(mediaAssets.basePath, basePath));
}

/** Alt-Texte je Pfad – für Bilder in Abschnitten des Shops */
export async function mediaAlts(tx: Tx): Promise<Map<string, string>> {
  const rows = await tx
    .select({ basePath: mediaAssets.basePath, alt: mediaAssets.alt })
    .from(mediaAssets)
    .where(sql`${mediaAssets.alt} <> ''`);
  return new Map(rows.map((r) => [r.basePath, r.alt]));
}

export interface ProductMedia {
  id: string;
  productId: string;
  title: string;
  basePath: string;
  widths: number[];
  width: number;
  height: number;
  alt: string;
  createdAt: Date;
}

/** Alle Produktbilder mit ihrem Artikel, neueste zuerst */
export async function listProductMedia(tx: Tx, limit = 2000): Promise<ProductMedia[]> {
  return tx
    .select({
      id: productImages.id,
      productId: productImages.productId,
      title: products.title,
      basePath: productImages.basePath,
      widths: productImages.widths,
      width: productImages.width,
      height: productImages.height,
      alt: productImages.alt,
      createdAt: productImages.createdAt,
    })
    .from(productImages)
    .innerJoin(products, eq(products.id, productImages.productId))
    .orderBy(desc(productImages.createdAt), asc(productImages.position))
    .limit(limit);
}
