import { sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  AI_ADDON_PLANS,
  INTERNAL_LIMITS,
  PLAN_LIMITS,
  planOf,
  type PlanId,
  type PlanLimits,
} from "../plans.js";
import { tenantBilling } from "./billing.js";
import { countProducts, countUsers } from "./usage.js";

/*
 * Grenzen der Tarife durchsetzen (Sprint T2). Geprüft wird hier in der Datenbank-Schicht, damit
 * Admin, REST-API, Claude und Importe dieselbe Regel haben. Ohne Abo gelten die Grenzen von
 * Start (ENTSCHEIDUNGEN.md, Punkt 42).
 */

/** Über der Grenze des Tarifs – die Meldung geht so an die Person */
export class LimitError extends Error {}

export interface TenantLimits {
  /** Tarif, der gerade gilt; „internal“ für Demo und nordfaden, null ohne Abo */
  plan: PlanId | "internal" | null;
  limits: PlanLimits;
}

export async function tenantLimits(tx: Tx, now = new Date()): Promise<TenantLimits> {
  const billing = await tenantBilling(tx, now);
  if (billing.internal) return { plan: "internal", limits: INTERNAL_LIMITS };
  const plan = billing.current?.plan ?? null;
  // „+ KI“ hängt am laufenden Abo
  const aiRuns = plan && AI_ADDON_PLANS.includes(plan) ? (billing.current?.aiRuns ?? 0) : 0;
  return { plan, limits: { ...PLAN_LIMITS[plan ?? "start"], aiRuns } };
}

/** Name des Tarifs für Meldungen – „ohne Abo“ zählt wie Start */
function planLabel(plan: TenantLimits["plan"]): string {
  return plan && plan !== "internal" ? planOf(plan).name : "Start (ohne Abo)";
}

/**
 * Vor dem Anlegen eines Artikels. Die Sperre je Firma lässt zwei gleichzeitige Anlagen
 * nacheinander zählen, damit keine über die Grenze rutscht.
 */
export async function assertCanAddProduct(tx: Tx): Promise<void> {
  const { plan, limits } = await tenantLimits(tx);
  if (limits.products === null) return;
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('products:' || app_tenant_id()::text))`,
  );
  if ((await countProducts(tx)) >= limits.products) {
    throw new LimitError(
      `Im Tarif ${planLabel(plan)} sind höchstens ${limits.products} Artikel möglich. Mit dem Tarif Shop gibt es keine Grenze (Einstellungen → Abo-Tarif).`,
    );
  }
}

/** Vor einer Einladung: Mitglieder plus offene Einladungen zählen */
export async function assertCanAddUser(tx: Tx): Promise<void> {
  const { plan, limits } = await tenantLimits(tx);
  if ((await countUsers(tx)) >= limits.users) {
    throw new LimitError(
      limits.users === 1
        ? `Im Tarif ${planLabel(plan)} gibt es nur einen Nutzer. Ab dem Tarif Shop kannst du dein Team einladen (Einstellungen → Abo-Tarif).`
        : `Im Tarif ${planLabel(plan)} sind höchstens ${limits.users} Nutzer möglich (offene Einladungen zählen mit). Mehr gibt es im Tarif Team.`,
    );
  }
}
