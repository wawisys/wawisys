import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { productImages, productVideos } from "../schema/index.js";

/* Produktbilder. Wie catalog.ts: alle Funktionen erwarten eine Transaktion aus withTenant. */

export type ProductImage = typeof productImages.$inferSelect;

export const MAX_IMAGES_PER_PRODUCT = 20;

export async function listProductImages(tx: Tx, productId: string): Promise<ProductImage[]> {
  return tx
    .select()
    .from(productImages)
    .where(eq(productImages.productId, productId))
    .orderBy(asc(productImages.position), asc(productImages.createdAt));
}

export async function countProductImages(tx: Tx, productId: string): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(productImages)
    .where(eq(productImages.productId, productId));
  return row?.n ?? 0;
}

export interface NewImage {
  productId: string;
  basePath: string;
  widths: number[];
  width: number;
  height: number;
}

/** Nächste freie Stelle der Galerie – Bilder und Videos teilen sich die Reihe (Sprint Q10). */
export async function nextMediaPosition(tx: Tx, productId: string): Promise<number> {
  const [row] = await tx.execute<{ p: number }>(sql`
    select coalesce(max(position), -1)::int + 1 as p from (
      select ${productImages.position} as position from ${productImages}
        where ${productImages.productId} = ${productId}
      union all
      select ${productVideos.position} from ${productVideos}
        where ${productVideos.productId} = ${productId}
    ) m`);
  return Number(row?.p ?? 0);
}

/** Neues Bild hinten anhängen. */
export async function addProductImage(
  tx: Tx,
  tenantId: string,
  image: NewImage,
): Promise<ProductImage> {
  const [row] = await tx
    .insert(productImages)
    .values({ tenantId, ...image, position: await nextMediaPosition(tx, image.productId) })
    .returning();
  return row!;
}

/**
 * Datei eines Bildes tauschen; Position, Alt-Text und Variante bleiben. Gibt den alten Stand zurück –
 * dessen Dateien räumt der Aufrufer danach weg. null = Bild gehört nicht zu diesem Artikel.
 */
export async function replaceProductImage(
  tx: Tx,
  productId: string,
  id: string,
  file: Omit<NewImage, "productId">,
): Promise<ProductImage | null> {
  const own = and(eq(productImages.id, id), eq(productImages.productId, productId));
  const [old] = await tx.select().from(productImages).where(own).for("update");
  if (!old) return null;
  const { basePath, widths, width, height } = file;
  await tx.update(productImages).set({ basePath, widths, width, height }).where(own);
  return old;
}

export async function updateProductImage(
  tx: Tx,
  id: string,
  patch: { alt?: string; variantId?: string | null },
): Promise<void> {
  await tx.update(productImages).set(patch).where(eq(productImages.id, id));
}

/** Reihenfolge setzen; IDs anderer Artikel werden ignoriert. */
export async function reorderProductImages(
  tx: Tx,
  productId: string,
  ids: string[],
): Promise<void> {
  for (const [position, id] of ids.entries()) {
    await tx
      .update(productImages)
      .set({ position })
      .where(and(eq(productImages.id, id), eq(productImages.productId, productId)));
  }
}

/** Löscht den Eintrag und gibt ihn zurück – die Dateien räumt der Aufrufer danach weg. */
export async function deleteProductImage(tx: Tx, id: string): Promise<ProductImage | null> {
  const [row] = await tx.delete(productImages).where(eq(productImages.id, id)).returning();
  return row ?? null;
}
