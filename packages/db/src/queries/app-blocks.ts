import { and, eq, sql } from "drizzle-orm";
import {
  BLOCK_RETRY,
  BLOCK_STALE_DAYS,
  type AppBlockContent,
  type BlockPosition,
} from "../app-block-rules.js";
import type { Executor, Tx } from "../client.js";
import { appBlocks, customAppInstallations } from "../schema/index.js";

/*
 * Blöcke von Apps im Shop (Sprint F3). Shop: gespeicherten Stand lesen und Fehlendes vormerken.
 * Worker: Fälliges holen und speichern. Firma: Platz wählen, neu laden. Alles in withTenant, außer
 * dueAppBlocks (über alle Firmen, SECURITY DEFINER).
 */

export interface ShopAppBlock {
  installationId: string;
  appName: string;
  developerName: string;
  privacyUrl: string | null;
  position: BlockPosition;
  content: AppBlockContent;
}

/**
 * Blöcke zu einem Artikel, sofort aus dem Speicher. Fehlt einer oder ist er abgelaufen, merkt der
 * Aufruf ihn einmal vor; der Worker holt ihn, der nächste Besucher sieht ihn. Nach einer Woche
 * ohne Antwort der App verschwindet ein alter Stand.
 */
export async function productAppBlocks(
  tx: Tx,
  tenantId: string,
  productId: string,
): Promise<ShopAppBlock[]> {
  const rows = await tx.execute<{
    id: string;
    app_name: string;
    developer_name: string;
    privacy_url: string | null;
    block_position: BlockPosition;
    content: AppBlockContent | null;
    due: boolean;
  }>(sql`
    select i.id, i.app_name, i.developer_name, i.privacy_url, i.block_position,
      case when b.fetched_at > now() - make_interval(days => ${BLOCK_STALE_DAYS})
        then b.content end as content,
      (b.id is null or (b.requested_at is null and b.next_fetch_at <= now())) as due
    from custom_app_shop_blocks() i
    left join app_blocks b on b.installation_id = i.id and b.product_id = ${productId}
    order by i.app_name, i.id`);
  for (const r of rows)
    if (r.due)
      await tx
        .insert(appBlocks)
        .values({ tenantId, installationId: r.id, productId, requestedAt: sql`now()` })
        .onConflictDoUpdate({
          target: [appBlocks.installationId, appBlocks.productId],
          set: { requestedAt: sql`now()` },
        });
  return rows
    .filter((r) => r.content !== null)
    .map((r) => ({
      installationId: r.id,
      appName: r.app_name,
      developerName: r.developer_name,
      privacyUrl: r.privacy_url,
      position: r.block_position,
      content: r.content!,
    }));
}

/** Domains sichtbarer Blöcke für `frame-src` des Shops */
export async function shopBlockOrigins(tx: Tx): Promise<string[]> {
  const rows = await tx.execute<{ block_url: string }>(
    sql`select block_url from custom_app_shop_blocks()`,
  );
  return [...new Set(rows.map((r) => new URL(r.block_url).origin))];
}

/** Platz im Shop wählen; null = nicht zeigen. false = Verbindung oder Block gibt es nicht. */
export async function setAppBlockPosition(
  tx: Tx,
  installationId: string,
  position: BlockPosition | null,
): Promise<boolean> {
  const rows = await tx
    .update(customAppInstallations)
    .set({ blockPosition: position })
    .where(
      and(
        eq(customAppInstallations.id, installationId),
        sql`${customAppInstallations.removedAt} is null`,
        sql`${customAppInstallations.blockUrl} is not null`,
      ),
    )
    .returning({ id: customAppInstallations.id });
  return rows.length > 0;
}

/** Alle gespeicherten Blöcke der App neu holen; bis dahin bleibt der alte Stand sichtbar */
export async function refreshAppBlocks(tx: Tx, installationId: string): Promise<number> {
  const rows = await tx
    .update(appBlocks)
    .set({ nextFetchAt: sql`now()`, requestedAt: sql`now()` })
    .where(eq(appBlocks.installationId, installationId))
    .returning({ id: appBlocks.id });
  return rows.length;
}

export interface AppBlockStatus {
  /** Artikel mit Inhalt */
  shown: number;
  /** Artikel, zu denen die App schon geantwortet hat */
  loaded: number;
  pending: number;
  lastFetchedAt: Date | null;
  /** jüngster Fehler, wenn er noch besteht */
  error: string | null;
}

/** Stand je Verbindung für die Verwaltung */
export async function appBlockStatus(tx: Tx): Promise<Map<string, AppBlockStatus>> {
  const rows = await tx
    .select({
      id: appBlocks.installationId,
      shown: sql<number>`count(${appBlocks.content})::int`,
      loaded: sql<number>`count(${appBlocks.fetchedAt})::int`,
      pending: sql<number>`count(${appBlocks.requestedAt})::int`,
      last: sql<string | null>`max(${appBlocks.fetchedAt})`,
      error: sql<
        string | null
      >`(array_agg(${appBlocks.error} order by ${appBlocks.nextFetchAt} desc) filter (where ${appBlocks.error} is not null))[1]`,
    })
    .from(appBlocks)
    .groupBy(appBlocks.installationId);
  return new Map(
    rows.map((r) => [
      r.id,
      {
        shown: r.shown,
        loaded: r.loaded,
        pending: r.pending,
        lastFetchedAt: r.last ? new Date(r.last) : null,
        error: r.error,
      },
    ]),
  );
}

// ---------------------------------------------------------------- Worker

/** Vorgemerkte Blöcke aller Firmen, je App höchstens 20 – eine große bremst die anderen nicht */
export async function dueAppBlocks(
  db: Executor,
  limit = 60,
): Promise<{ id: string; tenantId: string }[]> {
  const rows = await db.execute<{ id: string; tenant_id: string }>(
    sql`select * from app_blocks_due(${limit})`,
  );
  return rows.map((r) => ({ id: r.id, tenantId: r.tenant_id }));
}

export interface AppBlockJob {
  id: string;
  installationId: string;
  clientId: string;
  blockUrl: string;
  sessionSecretEncrypted: string;
  position: BlockPosition;
  product: { id: string; slug: string; title: string; skus: string[] };
}

/**
 * Einen vorgemerkten Block übernehmen; null = erledigt, App entfernt, schon in Arbeit oder ein
 * Artikel, den nicht jeder sehen darf (Entwurf, nur für Mitglieder). Die
 * nächste Abholung rückt gleich nach hinten, damit ein zweiter Worker nicht dasselbe holt.
 */
export async function claimAppBlock(tx: Tx, id: string): Promise<AppBlockJob | null> {
  const claimed = await tx
    .update(appBlocks)
    .set({ requestedAt: null, nextFetchAt: sql`now() + make_interval(secs => ${BLOCK_RETRY})` })
    .where(
      and(
        eq(appBlocks.id, id),
        sql`${appBlocks.requestedAt} is not null`,
        sql`${appBlocks.nextFetchAt} <= now()`,
      ),
    )
    .returning({ installationId: appBlocks.installationId, productId: appBlocks.productId });
  if (!claimed[0]) return null;
  const { installationId, productId } = claimed[0];
  const [row] = await tx.execute<{
    client_id: string;
    block_url: string;
    session_secret_encrypted: string;
    block_position: BlockPosition;
    slug: string;
    title: string;
    skus: string[];
  }>(sql`
    select i.client_id, i.block_url, i.session_secret_encrypted, i.block_position, p.slug, p.title,
      array(select v.sku from variants v where v.product_id = p.id order by v.sku limit 100) as skus
    from custom_app_shop_blocks() i join products p on p.id = ${productId}
      and p.active and not p.members_only
      and not exists (select 1 from categories c where c.id = p.category_id and c.members_only)
    where i.id = ${installationId}`);
  return row
    ? {
        id,
        installationId,
        clientId: row.client_id,
        blockUrl: row.block_url,
        sessionSecretEncrypted: row.session_secret_encrypted,
        position: row.block_position,
        product: { id: productId, slug: row.slug, title: row.title, skus: row.skus },
      }
    : null;
}

/** Antwort speichern. Bei einem Fehler bleibt der letzte gute Stand, neuer Versuch später. */
export async function saveAppBlock(
  tx: Tx,
  id: string,
  result: { content: AppBlockContent | null; ttl: number } | { error: string },
): Promise<void> {
  await tx
    .update(appBlocks)
    .set(
      "error" in result
        ? { error: result.error.slice(0, 200) }
        : {
            content: result.content,
            error: null,
            fetchedAt: sql`now()`,
            nextFetchAt: sql`now() + make_interval(secs => ${result.ttl})`,
          },
    )
    .where(eq(appBlocks.id, id));
}
