import { sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { tenantBlocks } from "../schema/index.js";

/*
 * Betreiber-Bereich (Sprint B). Alles über SECURITY-DEFINER-Funktionen (Migration 0093): Wer
 * Betreiber ist, prüft der Server vorher (OPERATOR_EMAILS); `actorId` ist die angemeldete Person,
 * jede Änderung landet im Betreiber-Protokoll. Nur Kennzahlen und Kontakt – keine Inhalte.
 */

export interface OperatorStats {
  tenants: number;
  users: number;
  liveShops: number;
  orders7d: number;
  paidPlans: number;
  blockedTenants: number;
}

export async function operatorStats(db: Executor, actorId: string): Promise<OperatorStats> {
  const [r] = await db.execute<Record<string, string>>(
    sql`select * from operator_stats(${actorId})`,
  );
  const n = (v: string | undefined) => Number(v ?? 0);
  return {
    tenants: n(r?.tenants),
    users: n(r?.users),
    liveShops: n(r?.live_shops),
    orders7d: n(r?.orders_7d),
    paidPlans: n(r?.paid_plans),
    blockedTenants: n(r?.blocked_tenants),
  };
}

export interface OperatorTenant {
  tenantId: string;
  name: string;
  slug: string;
  plan: "free" | "internal";
  createdAt: Date;
  ownerName: string | null;
  ownerEmail: string | null;
  members: number;
  products: number;
  orders30d: number;
  shopStatus: "draft" | "live" | null;
  domains: string | null;
  tarif: string | null;
  tarifStatus: string | null;
  lastActivity: Date | null;
  blockedAt: Date | null;
  blockedReason: string | null;
}

type TenantRow = {
  tenant_id: string;
  name: string;
  slug: string;
  plan: string;
  created_at: string | Date;
  owner_name: string | null;
  owner_email: string | null;
  members: string;
  products: string;
  orders_30d: string;
  shop_status: string | null;
  domains: string | null;
  tarif: string | null;
  tarif_status: string | null;
  last_activity: string | Date | null;
  blocked_at: string | Date | null;
  blocked_reason: string | null;
};

const date = (v: string | Date | null) => (v === null ? null : new Date(v));

export async function operatorTenants(
  db: Executor,
  actorId: string,
  opts: { search?: string; tenantId?: string; limit?: number } = {},
): Promise<OperatorTenant[]> {
  const rows = await db.execute<TenantRow>(
    sql`select * from operator_tenants(${actorId}, ${opts.search?.trim() ?? ""}, ${opts.tenantId ?? null}::uuid, ${opts.limit ?? 200})`,
  );
  return rows.map((r) => ({
    tenantId: r.tenant_id,
    name: r.name,
    slug: r.slug,
    plan: r.plan as OperatorTenant["plan"],
    createdAt: new Date(r.created_at),
    ownerName: r.owner_name,
    ownerEmail: r.owner_email,
    members: Number(r.members),
    products: Number(r.products),
    orders30d: Number(r.orders_30d),
    shopStatus: r.shop_status as OperatorTenant["shopStatus"],
    domains: r.domains,
    tarif: r.tarif,
    tarifStatus: r.tarif_status,
    lastActivity: date(r.last_activity),
    blockedAt: date(r.blocked_at),
    blockedReason: r.blocked_reason,
  }));
}

export interface OperatorUser {
  userId: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: Date;
  lastSeen: Date | null;
  /** Rolle in der abgefragten Firma (nur mit tenantId) */
  role: string | null;
  tenants: string | null;
  ownerOf: number;
  blockedAt: Date | null;
  blockedReason: string | null;
}

export async function operatorUsers(
  db: Executor,
  actorId: string,
  opts: { search?: string; tenantId?: string; limit?: number } = {},
): Promise<OperatorUser[]> {
  const rows = await db.execute<{
    user_id: string;
    name: string;
    email: string;
    email_verified: boolean;
    created_at: string | Date;
    last_seen: string | Date | null;
    role: string | null;
    tenants: string | null;
    owner_of: string;
    blocked_at: string | Date | null;
    blocked_reason: string | null;
  }>(
    sql`select * from operator_users(${actorId}, ${opts.search?.trim() ?? ""}, ${opts.tenantId ?? null}::uuid, ${opts.limit ?? 200})`,
  );
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    email: r.email,
    emailVerified: r.email_verified,
    createdAt: new Date(r.created_at),
    lastSeen: date(r.last_seen),
    role: r.role,
    tenants: r.tenants,
    ownerOf: Number(r.owner_of),
    blockedAt: date(r.blocked_at),
    blockedReason: r.blocked_reason,
  }));
}

export interface OperatorLogEntry {
  id: string;
  createdAt: Date;
  actorEmail: string;
  action: string;
  tenantId: string | null;
  userId: string | null;
  reason: string | null;
  detail: Record<string, unknown>;
}

export async function operatorLog(
  db: Executor,
  actorId: string,
  limit = 100,
): Promise<OperatorLogEntry[]> {
  const rows = await db.execute<{
    id: string;
    created_at: string | Date;
    actor_email: string;
    action: string;
    tenant_id: string | null;
    user_id: string | null;
    reason: string | null;
    detail: Record<string, unknown>;
  }>(sql`select * from operator_log_list(${actorId}, ${limit})`);
  return rows.map((r) => ({
    id: r.id,
    createdAt: new Date(r.created_at),
    actorEmail: r.actor_email,
    action: r.action,
    tenantId: r.tenant_id,
    userId: r.user_id,
    reason: r.reason,
    detail: r.detail ?? {},
  }));
}

export const OPERATOR_REFUSALS = {
  actor: "Diese Aktion ist dir nicht erlaubt.",
  not_found: "Gibt es nicht mehr.",
  already: "Ist schon gesperrt.",
  not_blocked: "Ist nicht gesperrt.",
  self: "Dich selbst kannst du hier nicht sperren oder löschen.",
  owner: "Die Person ist Inhaber einer Firma. Erst die Firma löschen oder den Inhaber wechseln.",
  internal: "Diese Firma gehört zu wawisys und lässt sich nicht löschen.",
  invoices:
    "Die Firma hat echte Rechnungen – die müssen 10 Jahre aufbewahrt werden. Bitte sperren statt löschen.",
  subscription: "Die Firma hat einen laufenden Tarif. Erst bei PayPal kündigen.",
  domains: "Die Firma hat eigene Domains. Erst die Domains entfernen (Ingress bei mittwald).",
  unchanged: "Steht schon so.",
} as const;
export type OperatorRefusal = keyof typeof OPERATOR_REFUSALS;

async function call(db: Executor, query: ReturnType<typeof sql>): Promise<OperatorRefusal | null> {
  const [row] = await db.execute<{ refusal: OperatorRefusal | null }>(query);
  return row?.refusal ?? null;
}

export const blockTenant = (db: Executor, actorId: string, tenantId: string, reason: string) =>
  call(db, sql`select operator_block_tenant(${actorId}, ${tenantId}::uuid, ${reason}) as refusal`);
export const unblockTenant = (db: Executor, actorId: string, tenantId: string) =>
  call(db, sql`select operator_unblock_tenant(${actorId}, ${tenantId}::uuid) as refusal`);
export const blockUser = (db: Executor, actorId: string, userId: string, reason: string) =>
  call(db, sql`select operator_block_user(${actorId}, ${userId}, ${reason}) as refusal`);
export const unblockUser = (db: Executor, actorId: string, userId: string) =>
  call(db, sql`select operator_unblock_user(${actorId}, ${userId}) as refusal`);
/** Firma intern führen (kostenlos, ohne Abo) oder zurück auf „free“ – nicht bei laufendem Abo */
export const setTenantPlan = (
  db: Executor,
  actorId: string,
  tenantId: string,
  plan: "free" | "internal",
  reason: string,
) =>
  call(
    db,
    sql`select operator_set_tenant_plan(${actorId}, ${tenantId}::uuid, ${plan}, ${reason}) as refusal`,
  );
export const operatorDeleteTenant = (db: Executor, actorId: string, tenantId: string) =>
  call(db, sql`select operator_delete_tenant(${actorId}, ${tenantId}::uuid) as refusal`);
export const operatorDeleteUser = (db: Executor, actorId: string, userId: string) =>
  call(db, sql`select operator_delete_user(${actorId}, ${userId}) as refusal`);

/** Grund der Sperre einer Person oder null (Anmeldung, Sitzung) */
export async function userBlockReason(db: Executor, userId: string): Promise<string | null> {
  const [row] = await db.execute<{ reason: string | null }>(
    sql`select user_block_reason(${userId}) as reason`,
  );
  return row?.reason ?? null;
}

/** Shop zu Slug oder Domain gesperrt? (Storefront: „vorübergehend nicht erreichbar“) */
export async function isShopBlocked(
  db: Executor,
  target: { slug?: string; hostname?: string },
): Promise<boolean> {
  const [row] = await db.execute<{ blocked: boolean }>(
    sql`select shop_blocked(${target.slug ?? null}, ${target.hostname ?? null}) as blocked`,
  );
  return row?.blocked ?? false;
}

/** Die eigene Sperre (withTenant) – für den Hinweis im Admin */
export async function ownTenantBlock(tx: Tx): Promise<{ reason: string; createdAt: Date } | null> {
  const [row] = await tx
    .select({ reason: tenantBlocks.reason, createdAt: tenantBlocks.createdAt })
    .from(tenantBlocks);
  return row ?? null;
}
