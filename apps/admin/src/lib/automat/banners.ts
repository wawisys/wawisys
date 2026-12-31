import {
  bannerColors,
  openCampaigns,
  saveCampaignImages,
  withTenant,
  type CampaignView,
} from "@wawisys/db";
import { BANNER_FORMATS, type BannerFormat } from "@wawisys/db/automat";
import { fitImagePng, imageAsJpeg, removeRendered, storeRendered } from "@wawisys/media";
import { db } from "../db";
import { STORAGE_ROOT, tenantDir } from "../storage";
import { campaignKey, renderBannerPng, renderBasePath, type BannerColors } from "./banner-image";

/*
 * Bilder der Angebotsbanner aktuell halten (KI Automat Sprint 4): nach dem Vorschlag, bei jeder
 * Rabattstufe, nach neuer Vorlage oder eigenem Bild. Ein Fehler steht an der Kampagne, das Banner
 * im Shop (HTML) ist davon nie betroffen.
 */

const FORMATS = Object.keys(BANNER_FORMATS) as BannerFormat[];

async function render(tenantId: string, campaign: CampaignView, colors: BannerColors, key: string) {
  // Fertiges Banner (Sprint M16): so wie es ist, ohne Beschnitt in jedes Format gesetzt
  if (campaign.ownBanner) {
    const images: Partial<Record<BannerFormat, { webp: string; jpg: string }>> = {};
    for (const format of FORMATS) {
      const png = await fitImagePng(
        STORAGE_ROOT,
        campaign.ownBanner,
        BANNER_FORMATS[format],
        colors.surface,
      );
      if (!png) throw new Error("Das fertige Banner fehlt in den Medien.");
      images[format] = await storeRendered(
        STORAGE_ROOT,
        renderBasePath(tenantDir(tenantId), campaign.id, key, format),
        png,
      );
    }
    return images;
  }
  const picture = campaign.customImage ?? campaign.productImage;
  // Fotobreite: so groß wie das breiteste Format, das es braucht
  const photo = picture ? await imageAsJpeg(STORAGE_ROOT, picture, 1280) : null;
  const images: Partial<Record<BannerFormat, { webp: string; jpg: string }>> = {};
  for (const format of FORMATS) {
    const png = await renderBannerPng(format, {
      content: campaign.content,
      colors,
      template: campaign.template,
      photo,
    });
    images[format] = await storeRendered(
      STORAGE_ROOT,
      renderBasePath(tenantDir(tenantId), campaign.id, key, format),
      png,
    );
  }
  return images;
}

/** Alle offenen Kampagnen einer Firma; gibt die Zahl der neu gerenderten zurück */
export async function syncCampaignImages(tenantId: string, force = false): Promise<number> {
  const { campaigns, colors } = await withTenant(db, tenantId, async (tx) => ({
    campaigns: await openCampaigns(tx),
    colors: await bannerColors(tx),
  }));
  let n = 0;
  for (const campaign of campaigns) {
    const key = campaignKey(campaign, colors);
    if (!force && key === campaign.renderKey) continue;
    try {
      const images = await render(tenantId, campaign, colors, key);
      await withTenant(db, tenantId, (tx) =>
        saveCampaignImages(tx, campaign.id, { images, renderKey: key }),
      );
      // Alte Dateien weg, sobald die neuen gespeichert sind
      const old = Object.values(campaign.images ?? {}).flatMap((f) => [f.webp, f.jpg]);
      const fresh = new Set(Object.values(images).flatMap((f) => [f.webp, f.jpg]));
      await removeRendered(
        STORAGE_ROOT,
        old.filter((f) => !fresh.has(f)),
      );
      n++;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[automat] Banner ${campaign.id}: ${message}`);
      await withTenant(db, tenantId, (tx) =>
        saveCampaignImages(tx, campaign.id, { error: `Bilder nicht erzeugt: ${message}` }),
      );
    }
  }
  return n;
}
