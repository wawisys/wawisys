import { sql } from "drizzle-orm";
import { can, isRole, scopesWithinRole, type Role } from "../roles.js";
import type { Executor } from "../client.js";

/*
 * Abfragen über Tenant-Grenzen hinweg. Sie laufen über SECURITY-DEFINER-Funktionen
 * (Migration 0001_rls.sql), die genau eine schmale Frage beantworten – die App bekommt dadurch
 * keinen allgemeinen Lesezugriff an RLS vorbei.
 */

export interface UserTenant {
  tenantId: string;
  name: string;
  slug: string;
  role: Role;
  /** Vom Betreiber gesperrt (Sprint B) – Admin zeigt nur einen Hinweis */
  blocked: boolean;
}

/** Alle Tenants, in denen das Konto Mitglied ist (für Login und Tenant-Wechsel). */
export async function listUserTenants(db: Executor, userId: string): Promise<UserTenant[]> {
  const rows = await db.execute<{
    tenant_id: string;
    name: string;
    slug: string;
    role: string;
    blocked: boolean;
  }>(sql`select tenant_id, name, slug, role, blocked from user_tenants(${userId})`);
  return rows.map((r) => ({
    tenantId: r.tenant_id,
    name: r.name,
    slug: r.slug,
    role: r.role as UserTenant["role"],
    blocked: r.blocked,
  }));
}

export interface ResolvedShop {
  shopId: string;
  tenantId: string;
  name: string;
  slug: string;
  status: "draft" | "live";
}

type ShopRow = { shop_id: string; tenant_id: string; name: string; slug: string; status: string };

function toShop(row: ShopRow | undefined): ResolvedShop | null {
  if (!row) return null;
  return {
    shopId: row.shop_id,
    tenantId: row.tenant_id,
    name: row.name,
    slug: row.slug,
    status: row.status as ResolvedShop["status"],
  };
}

/** Shop zu `<slug>.wawisys.com`. */
export async function findShopBySlug(db: Executor, slug: string): Promise<ResolvedShop | null> {
  const rows = await db.execute<ShopRow>(sql`select * from shop_by_slug(${slug})`);
  return toShop(rows[0]);
}

/** Shop zu einer eigenen Domain – nur, wenn die Domain verifiziert ist. */
export async function findShopByHostname(
  db: Executor,
  hostname: string,
): Promise<ResolvedShop | null> {
  const rows = await db.execute<ShopRow>(sql`select * from shop_by_hostname(${hostname})`);
  return toShop(rows[0]);
}

/** Ist der Shop-Slug noch frei? (Prüfung vor der Registrierung, ohne fremde Shops zu lesen.) */
export async function isShopSlugTaken(db: Executor, slug: string): Promise<boolean> {
  const rows = await db.execute<{ taken: boolean }>(sql`select shop_slug_taken(${slug}) as taken`);
  return rows[0]?.taken ?? false;
}

export interface ApiKeyMatch {
  id: string;
  tenantId: string;
  /** Nur die Scopes, die die anlegende Person mit ihrer heutigen Rolle selbst noch hat */
  scopes: string[];
}

/**
 * Gültiger API-Schlüssel zum Hash, sonst null. Gültig heißt: nicht widerrufen, die Person, die
 * ihn angelegt hat, ist noch im Team und darf mit ihrer heutigen Rolle Schlüssel führen. Wird sie
 * entfernt oder herabgestuft, endet der Schlüssel bzw. verliert die Rechte, die sie nicht mehr
 * hat – bei jeder Anfrage neu geprüft (Sicherheitsprüfung 26.10.2026).
 */
export async function findApiKeyByHash(db: Executor, hash: string): Promise<ApiKeyMatch | null> {
  const rows = await db.execute<{ id: string; tenant_id: string; scopes: string[]; role: string }>(
    sql`select * from api_key_by_hash(${hash})`,
  );
  const row = rows[0];
  if (!row || !isRole(row.role) || !can(row.role, "apikeys:write")) return null;
  const scopes = scopesWithinRole(row.scopes, row.role);
  return scopes.length > 0 ? { id: row.id, tenantId: row.tenant_id, scopes } : null;
}

/** Alle Shop-Slugs (für die Subdomains bei mittwald). */
export async function listShopSlugs(db: Executor): Promise<string[]> {
  const rows = await db.execute<{ slug: string }>(sql`select slug from shop_slugs()`);
  return rows.map((r) => r.slug);
}
