import { designImages, themeImageInUse, withTenant, type ShopTheme } from "@wawisys/db";
import { copyImage, removeImage } from "@wawisys/media";
import { db } from "./db";
import { STORAGE_ROOT, tenantDir } from "./storage";
import { shopUrl } from "./urls";

/*
 * Shop gestalten (Phase G): was Admin-Formular und MCP-Werkzeuge gemeinsam brauchen.
 */

type HeroImage = NonNullable<ShopTheme["heroImage"]>;

export const themeImageDir = (tenantId: string) => `${tenantDir(tenantId)}/theme`;

/** Ein ersetztes Bannerbild erst löschen, wenn kein Design – live, Entwurf, Version – es nutzt */
export async function dropIfUnused(tenantId: string, shopId: string, image: HeroImage | null) {
  if (!image) return;
  const used = await withTenant(db, tenantId, (tx) => themeImageInUse(tx, shopId, image.basePath));
  if (!used) await removeImage(STORAGE_ROOT, image);
}

/**
 * Bannerbild aus den vorhandenen Bildern (designImages). Ein Artikelbild wird kopiert, damit das
 * Banner bleibt, wenn der Artikel gelöscht wird; Bannerbilder anderer Designs und Bilder der
 * Medienbibliothek werden geteilt.
 * null = unbekannte Kennung.
 */
export async function pickHeroImage(
  tenantId: string,
  shopId: string,
  id: string,
): Promise<HeroImage | null> {
  const images = await withTenant(db, tenantId, (tx) => designImages(tx, shopId, 500));
  const found = images.find((i) => i.id === id);
  if (!found) return null;
  // Banner- und Bibliotheksbilder liegen schon im Design-Ordner und werden geteilt
  if (id.startsWith("banner-") || id.startsWith("medien-")) return found.image;
  return copyImage(STORAGE_ROOT, found.image, themeImageDir(tenantId));
}

/** Öffentliche Adresse eines Bildes im Shop (zum Anschauen) */
export function shopImageUrl(slug: string, image: HeroImage, width = 640): string {
  const w = image.widths.find((x) => x >= width) ?? image.widths.at(-1);
  // /media liegt an der Wurzel des Shop-Hosts, auch im Pfadmodus (localhost/s/<slug>)
  return `${new URL(shopUrl(slug)).origin}/media/${image.basePath}-${w}.webp`;
}

export const previewUrl = (slug: string, token: string) => `${shopUrl(slug)}/vorschau?t=${token}`;

/** Entwurfsänderungen durch Claude je Firma und Stunde (ENTSCHEIDUNGEN.md Punkt 37) */
export const CLAUDE_DRAFTS_PER_HOUR = 30;
