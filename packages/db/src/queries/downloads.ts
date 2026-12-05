import { createHmac, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import { orderItems, orders, productFiles, products, variants } from "../schema/index.js";

/*
 * Digitale Artikel und Ausgaben (S8 Schritt 3). Freigeschaltet wird je bezahlter Bestellung,
 * live gerechnet – was einmal bezahlt ist, bleibt abrufbar, auch nach Kündigung (ENTSCHEIDUNGEN 63):
 * - Dateien ohne Datum gehören zum Artikel: jeder Kauf bekommt sie.
 * - Ausgaben (mit Datum): Einzelkauf und erste Abo-Bestellung bekommen die beim Kauf aktuelle,
 *   jede Abo-Bestellung dazu alle, die in ihrer bezahlten Zeit erscheinen (Bestelltag plus
 *   Intervall, bei Prepaid mal Anzahl Lieferungen).
 * Alle Funktionen erwarten withTenant.
 */

export const MAX_DOWNLOAD_BYTES = 200 * 1024 * 1024;
/** Gültigkeit eines Download-Links */
export const DOWNLOAD_LINK_HOURS = 24;

export type ProductFile = typeof productFiles.$inferSelect;

export class DownloadError extends Error {}

export async function listProductFiles(tx: Tx, productId: string): Promise<ProductFile[]> {
  return tx
    .select()
    .from(productFiles)
    .where(eq(productFiles.productId, productId))
    .orderBy(sql`${productFiles.releasedAt} desc nulls first`, asc(productFiles.createdAt));
}

export async function addProductFile(
  tx: Tx,
  tenantId: string,
  input: {
    productId: string;
    name: string;
    fileName: string;
    path: string;
    size: number;
    mime: string;
    releasedAt: Date | null;
  },
): Promise<ProductFile> {
  if (input.size <= 0 || input.size > MAX_DOWNLOAD_BYTES)
    throw new DownloadError("Die Datei darf höchstens 200 MB groß sein.");
  const [row] = await tx
    .insert(productFiles)
    .values({ tenantId, ...input })
    .returning();
  return row!;
}

export async function updateProductFile(
  tx: Tx,
  id: string,
  input: { name: string; releasedAt: Date | null },
): Promise<boolean> {
  const rows = await tx
    .update(productFiles)
    .set(input)
    .where(eq(productFiles.id, id))
    .returning({ id: productFiles.id });
  return rows.length > 0;
}

/** Entfernt die Zeile und gibt den Pfad zurück (die Datei löscht der Aufrufer) */
export async function deleteProductFile(tx: Tx, id: string): Promise<string | null> {
  const [row] = await tx
    .delete(productFiles)
    .where(eq(productFiles.id, id))
    .returning({ path: productFiles.path });
  return row?.path ?? null;
}

const TERMS = sql.raw('"order_items"."subscription_terms"');

/** Bezahlte Zeit einer Abo-Position: Intervall mal Lieferungen im Block */
const coverage = sql`make_interval(
  days => case ${TERMS} ->> 'intervalUnit' when 'day' then 1 else 0 end
    * (${TERMS} ->> 'intervalCount')::int * coalesce((${TERMS} -> 'prepaid' ->> 'deliveries')::int, 1),
  weeks => case ${TERMS} ->> 'intervalUnit' when 'week' then 1 else 0 end
    * (${TERMS} ->> 'intervalCount')::int * coalesce((${TERMS} -> 'prepaid' ->> 'deliveries')::int, 1),
  months => case ${TERMS} ->> 'intervalUnit' when 'month' then 1 else 0 end
    * (${TERMS} ->> 'intervalCount')::int * coalesce((${TERMS} -> 'prepaid' ->> 'deliveries')::int, 1),
  years => case ${TERMS} ->> 'intervalUnit' when 'year' then 1 else 0 end
    * (${TERMS} ->> 'intervalCount')::int * coalesce((${TERMS} -> 'prepaid' ->> 'deliveries')::int, 1))`;

/** Diese bezahlte Bestellposition schaltet die Datei frei (Regeln oben) */
function entitled(now: Date): SQL {
  const at = now.toISOString();
  const ordered = sql`${orders.createdAt}`;
  return sql`${orders.status} in ('paid', 'shipped') and ${orders.refundedAt} is null
    and (${productFiles.releasedAt} is null
      or (${productFiles.releasedAt} <= ${at}::timestamptz
        and ((coalesce(${orders.subscriptionCycle}, 1) = 1
            and ${productFiles.releasedAt} = (select max(f2.released_at) from ${productFiles} f2
              where f2.product_id = ${productFiles.productId} and f2.released_at <= ${ordered}))
          or (${TERMS} is not null and ${productFiles.releasedAt} >= ${ordered}
            and ${productFiles.releasedAt} < ${ordered} + ${coverage}))))`;
}

export interface Download {
  fileId: string;
  orderId: string;
  orderNumber: number;
  productTitle: string;
  name: string;
  fileName: string;
  size: number;
  releasedAt: Date | null;
}

async function downloads(tx: Tx, where: SQL, now: Date): Promise<Download[]> {
  const rows = await tx
    .selectDistinctOn([productFiles.id], {
      fileId: productFiles.id,
      orderId: orders.id,
      orderNumber: orders.number,
      productTitle: products.title,
      name: productFiles.name,
      fileName: productFiles.fileName,
      size: productFiles.size,
      releasedAt: productFiles.releasedAt,
      ordered: orders.createdAt,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(variants, eq(variants.id, orderItems.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .innerJoin(productFiles, eq(productFiles.productId, variants.productId))
    .where(and(where, entitled(now)))
    // Je Datei die älteste berechtigte Bestellung – der Link bleibt stabil
    .orderBy(productFiles.id, asc(orders.createdAt));
  return rows
    .map(({ ordered: _ordered, ...r }) => r)
    .sort(
      (a, b) =>
        a.productTitle.localeCompare(b.productTitle, "de") ||
        (b.releasedAt?.getTime() ?? Infinity) - (a.releasedAt?.getTime() ?? Infinity),
    );
}

/** Dateien, die eine Bestellung freischaltet (Bestellstatus-Seite, Mail) */
export async function downloadsForOrder(
  tx: Tx,
  orderId: string,
  now = new Date(),
): Promise<Download[]> {
  return downloads(tx, eq(orders.id, orderId), now);
}

/** Alle Dateien einer Adresse (Kundenportal) */
export async function downloadsForEmail(
  tx: Tx,
  email: string,
  now = new Date(),
): Promise<Download[]> {
  return downloads(tx, sql`lower(${orders.email}) = ${email.trim().toLowerCase()}`, now);
}

/** Darf die Bestellung die Datei laden? Dann Ablageort und Name, sonst null */
export async function downloadAccess(
  tx: Tx,
  orderId: string,
  fileId: string,
  now = new Date(),
): Promise<Pick<ProductFile, "path" | "fileName" | "mime" | "size"> | null> {
  const [row] = await tx
    .select({
      path: productFiles.path,
      fileName: productFiles.fileName,
      mime: productFiles.mime,
      size: productFiles.size,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(variants, eq(variants.id, orderItems.variantId))
    .innerJoin(productFiles, eq(productFiles.productId, variants.productId))
    .where(and(eq(orders.id, orderId), eq(productFiles.id, fileId), entitled(now)))
    .orderBy(desc(orders.createdAt))
    .limit(1);
  return row ?? null;
}

/* ---- Signierte Links: /download/<Bestellung>/<Datei>?bis=<Unix-Sekunden>&sig=<HMAC> ---- */

function signature(secret: string, orderId: string, fileId: string, expires: number): string {
  // Eigener Schlüssel abgeleitet aus dem Secret, damit eine Signatur nie anderswo passt
  const key = createHmac("sha256", secret).update("wawisys-download-v1").digest();
  return createHmac("sha256", key).update(`${orderId}:${fileId}:${expires}`).digest("base64url");
}

export function signDownload(
  secret: string,
  orderId: string,
  fileId: string,
  now = new Date(),
): { expires: number; sig: string } {
  const expires = Math.floor(now.getTime() / 1000) + DOWNLOAD_LINK_HOURS * 60 * 60;
  return { expires, sig: signature(secret, orderId, fileId, expires) };
}

/** Signatur gültig und nicht abgelaufen? */
export function verifyDownload(
  secret: string,
  orderId: string,
  fileId: string,
  expires: number,
  sig: string,
  now = new Date(),
): boolean {
  if (!Number.isInteger(expires) || expires * 1000 < now.getTime()) return false;
  const expected = Buffer.from(signature(secret, orderId, fileId, expires));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
