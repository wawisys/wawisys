import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  applyDiscountCode,
  DISCOUNT_CODE_PATTERN,
  discountProblem,
  normalizeDiscountCode,
  type AppliedDiscount,
  type DiscountKind,
} from "../discount-rules.js";
import { carts, discountCodes, discountRedemptions, orders } from "../schema/index.js";

/* Rabattcodes (Sprint P2). Alle Funktionen erwarten withTenant. */

export type DiscountCode = typeof discountCodes.$inferSelect;

export class DiscountError extends Error {}

export interface DiscountCodeInput {
  code: string;
  kind: DiscountKind;
  value: number;
  minSubtotal: number | null;
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  firstOrderOnly: boolean;
  active: boolean;
  /** Abos: nur erste Bestellung, die ersten n Lieferungen oder jede (nur Prozent) */
  subscriptionScope: "first" | "limited" | "forever";
  subscriptionDeliveries: number | null;
}

export type DiscountCodeListItem = DiscountCode & { redemptions: number; saved: number };

export async function listDiscountCodes(tx: Tx): Promise<DiscountCodeListItem[]> {
  const rows = await tx
    .select({
      code: discountCodes,
      redemptions: sql<number>`count(${discountRedemptions.id})::int`,
      saved: sql<number>`coalesce(sum(${discountRedemptions.amount}), 0)::int`,
    })
    .from(discountCodes)
    .leftJoin(discountRedemptions, eq(discountRedemptions.discountCodeId, discountCodes.id))
    .groupBy(discountCodes.id)
    .orderBy(asc(discountCodes.code));
  return rows.map((r) => ({ ...r.code, redemptions: r.redemptions, saved: r.saved }));
}

export async function getDiscountCode(tx: Tx, id: string): Promise<DiscountCodeListItem | null> {
  const rows = await listDiscountCodes(tx);
  return rows.find((r) => r.id === id) ?? null;
}

function values(input: DiscountCodeInput) {
  const code = normalizeDiscountCode(input.code);
  if (!DISCOUNT_CODE_PATTERN.test(code)) {
    throw new DiscountError("Der Code braucht 3–32 Zeichen: Buchstaben, Ziffern, - oder _.");
  }
  // Folgelieferungen nur mit Prozent – ein Betrag oder Gratisversand je Lieferung wäre ein anderes Abo
  const scope = input.kind === "percent" ? input.subscriptionScope : "first";
  return {
    ...input,
    code,
    value: input.kind === "free_shipping" ? 0 : input.value,
    subscriptionScope: scope,
    subscriptionDeliveries: scope === "limited" ? input.subscriptionDeliveries : null,
  };
}

async function codeTaken(tx: Tx, code: string, except: string | null): Promise<boolean> {
  const [row] = await tx
    .select({ id: discountCodes.id })
    .from(discountCodes)
    .where(and(eq(discountCodes.code, code), except ? ne(discountCodes.id, except) : undefined));
  return Boolean(row);
}

export async function createDiscountCode(
  tx: Tx,
  tenantId: string,
  input: DiscountCodeInput,
): Promise<DiscountCode> {
  const data = values(input);
  if (await codeTaken(tx, data.code, null)) throw new DiscountError("Diesen Code gibt es schon.");
  const [row] = await tx
    .insert(discountCodes)
    .values({ tenantId, ...data })
    .returning();
  return row!;
}

/**
 * Ändern. Ist der Code schon eingelöst, bleiben Code, Art und Wert fest – sonst zeigte die Liste
 * für alte Bestellungen einen anderen Rabatt, als sie bekommen haben.
 */
export async function updateDiscountCode(
  tx: Tx,
  id: string,
  input: DiscountCodeInput,
): Promise<DiscountCode> {
  const current = await getDiscountCode(tx, id);
  if (!current) throw new DiscountError("Rabattcode nicht gefunden.");
  const data = values(input);
  if (
    current.redemptions > 0 &&
    (data.code !== current.code ||
      data.kind !== current.kind ||
      data.value !== current.value ||
      data.subscriptionScope !== current.subscriptionScope ||
      data.subscriptionDeliveries !== current.subscriptionDeliveries)
  ) {
    throw new DiscountError(
      "Der Code wurde schon eingelöst – Code, Art, Wert und Geltung im Abo bleiben. Lege für andere Bedingungen einen neuen an.",
    );
  }
  if (await codeTaken(tx, data.code, id)) throw new DiscountError("Diesen Code gibt es schon.");
  const [row] = await tx
    .update(discountCodes)
    .set(data)
    .where(eq(discountCodes.id, id))
    .returning();
  return row!;
}

export async function setDiscountCodeActive(tx: Tx, id: string, active: boolean): Promise<void> {
  await tx.update(discountCodes).set({ active }).where(eq(discountCodes.id, id));
}

/** Löschen nur ohne Einlösungen – sonst pausieren */
export async function deleteDiscountCode(tx: Tx, id: string): Promise<void> {
  const current = await getDiscountCode(tx, id);
  if (!current) return;
  if (current.redemptions > 0) {
    throw new DiscountError("Der Code wurde schon eingelöst – du kannst ihn nur pausieren.");
  }
  await tx.delete(discountCodes).where(eq(discountCodes.id, id));
}

export type DiscountCheck = { ok: true; code: DiscountCode } | { ok: false; problem: string };

/**
 * Gilt der eingegebene Code? `email` erst in der Bestellung bekannt – dann zählen auch die
 * Grenzen je Kunde und „nur erste Bestellung“. `lock` sperrt den Code bis zum Ende der
 * Transaktion, damit parallele Bestellungen die Grenze nicht gemeinsam überschreiten.
 */
export async function checkDiscountCode(
  tx: Tx,
  input: string,
  options: { subtotal: number; email?: string | null; lock?: boolean; now?: Date },
): Promise<DiscountCheck> {
  const query = tx
    .select()
    .from(discountCodes)
    .where(eq(discountCodes.code, normalizeDiscountCode(input)));
  const [code] = options.lock ? await query.for("update") : await query;
  if (!code) return { ok: false, problem: "Diesen Code kennen wir nicht." };
  const problem = discountProblem(code, options.subtotal, options.now);
  if (problem) return { ok: false, problem };
  if (code.usageLimit !== null) {
    const [used] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(discountRedemptions)
      .where(eq(discountRedemptions.discountCodeId, code.id));
    if (used!.n >= code.usageLimit) {
      return { ok: false, problem: "Dieser Code ist schon vollständig eingelöst." };
    }
  }
  const email = options.email?.toLowerCase();
  if (email && code.perCustomerLimit !== null) {
    const [used] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(discountRedemptions)
      .where(
        and(eq(discountRedemptions.discountCodeId, code.id), eq(discountRedemptions.email, email)),
      );
    if (used!.n >= code.perCustomerLimit) {
      return {
        ok: false,
        problem:
          code.perCustomerLimit === 1
            ? "Du hast diesen Code schon eingelöst."
            : `Du hast diesen Code schon ${code.perCustomerLimit}-mal eingelöst.`,
      };
    }
  }
  if (email && code.firstOrderOnly) {
    const [earlier] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.email, email), ne(orders.status, "cancelled")))
      .limit(1);
    if (earlier) return { ok: false, problem: "Dieser Code gilt nur für die erste Bestellung." };
  }
  return { ok: true, code };
}

export interface DiscountQuote {
  /** Eingabe in gespeicherter Form */
  input: string;
  code: DiscountCode | null;
  /** Warum der Code nicht gilt; null = gilt */
  problem: string | null;
  applied: AppliedDiscount | null;
}

/** Code prüfen und auf die Zeilen rechnen (Warenkorb, Kasse, Bestellung) */
export async function quoteDiscount(
  tx: Tx,
  input: string,
  lineTotals: number[],
  options: { email?: string | null; lock?: boolean; now?: Date } = {},
): Promise<DiscountQuote> {
  const subtotal = lineTotals.reduce((a, b) => a + b, 0);
  const check = await checkDiscountCode(tx, input, { ...options, subtotal });
  const normalized = normalizeDiscountCode(input);
  if (!check.ok) return { input: normalized, code: null, problem: check.problem, applied: null };
  return {
    input: normalized,
    code: check.code,
    problem: null,
    applied: applyDiscountCode(check.code, lineTotals),
  };
}

export async function redeemDiscountCode(
  tx: Tx,
  tenantId: string,
  input: { discountCodeId: string; orderId: string; email: string; amount: number },
): Promise<void> {
  await tx
    .insert(discountRedemptions)
    .values({ tenantId, ...input, email: input.email.toLowerCase() });
}

/** Storno oder abgebrochene Zahlung: die Einlösung zählt nicht mehr */
export async function releaseDiscountCode(tx: Tx, orderId: string): Promise<void> {
  await tx.delete(discountRedemptions).where(eq(discountRedemptions.orderId, orderId));
}

/** Code im Korb merken (null = entfernen); ob er gilt, prüft jede Anzeige neu */
export async function setCartDiscountCode(
  tx: Tx,
  cartId: string,
  code: string | null,
): Promise<void> {
  await tx
    .update(carts)
    .set({ discountCode: code ? normalizeDiscountCode(code).slice(0, 32) : null })
    .where(eq(carts.id, cartId));
}
