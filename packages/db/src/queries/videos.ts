import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import type { ProductVideoKind } from "../catalog-rules.js";
import { productImages, productVideos } from "../schema/index.js";
import { nextMediaPosition } from "./images.js";

/*
 * Videos der Artikelgalerie (Sprint Q10). Wie images.ts: alle Funktionen erwarten eine
 * Transaktion aus withTenant. Bilder und Videos teilen sich `position`.
 */

export type ProductVideo = typeof productVideos.$inferSelect;

export async function listProductVideos(tx: Tx, productId: string): Promise<ProductVideo[]> {
  return tx
    .select()
    .from(productVideos)
    .where(eq(productVideos.productId, productId))
    .orderBy(asc(productVideos.position), asc(productVideos.createdAt));
}

export async function countProductVideos(tx: Tx, productId: string): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(productVideos)
    .where(eq(productVideos.productId, productId));
  return row?.n ?? 0;
}

export type NewVideo =
  | { productId: string; kind: "youtube" | "vimeo"; externalId: string; title?: string }
  | { productId: string; kind: "file"; path: string; size: number; title?: string };

/** Neues Video hinten an die Galerie hängen. */
export async function addProductVideo(
  tx: Tx,
  tenantId: string,
  video: NewVideo,
): Promise<ProductVideo> {
  const position = await nextMediaPosition(tx, video.productId);
  const [row] = await tx
    .insert(productVideos)
    .values({
      tenantId,
      productId: video.productId,
      kind: video.kind as ProductVideoKind,
      externalId: video.kind === "file" ? null : video.externalId,
      path: video.kind === "file" ? video.path : null,
      size: video.kind === "file" ? video.size : null,
      title: video.title ?? "",
      position,
    })
    .returning();
  return row!;
}

export async function updateProductVideo(
  tx: Tx,
  productId: string,
  id: string,
  patch: { title: string },
): Promise<boolean> {
  const rows = await tx
    .update(productVideos)
    .set(patch)
    .where(and(eq(productVideos.id, id), eq(productVideos.productId, productId)))
    .returning({ id: productVideos.id });
  return rows.length > 0;
}

/** Löscht den Eintrag und gibt ihn zurück – eine eigene Datei räumt der Aufrufer danach weg. */
export async function deleteProductVideo(
  tx: Tx,
  productId: string,
  id: string,
): Promise<ProductVideo | null> {
  const [row] = await tx
    .delete(productVideos)
    .where(and(eq(productVideos.id, id), eq(productVideos.productId, productId)))
    .returning();
  return row ?? null;
}

/**
 * Reihenfolge der ganzen Galerie (Bilder und Videos gemischt). Das Titelbild bleibt ein Bild:
 * Steht vorn ein Video, rückt das erste Bild davor. IDs anderer Artikel werden ignoriert.
 */
export async function reorderProductMedia(tx: Tx, productId: string, ids: string[]): Promise<void> {
  const imageIds = new Set(
    (
      await tx
        .select({ id: productImages.id })
        .from(productImages)
        .where(eq(productImages.productId, productId))
    ).map((r) => r.id),
  );
  const order = [...new Set(ids)];
  const firstImage = order.findIndex((id) => imageIds.has(id));
  if (firstImage > 0) order.unshift(...order.splice(firstImage, 1));
  for (const [position, id] of order.entries()) {
    if (imageIds.has(id))
      await tx.update(productImages).set({ position }).where(eq(productImages.id, id));
    else
      await tx
        .update(productVideos)
        .set({ position })
        .where(and(eq(productVideos.id, id), eq(productVideos.productId, productId)));
  }
}
