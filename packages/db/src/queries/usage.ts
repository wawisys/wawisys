import { and, count, eq, gt, gte, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { invitations, memberships, orders, products } from "../schema/index.js";

/** Was eine Firma gerade nutzt – gezählt gegen die Grenzen ihres Tarifs (Sprint T2) */
export interface Usage {
  products: number;
  /** Mitglieder plus offene, nicht abgelaufene Einladungen */
  users: number;
  /** Bestellungen im laufenden Kalendermonat (deutsche Zeit), ohne Testbestellungen */
  ordersThisMonth: number;
}

/** Beginn des laufenden Monats in deutscher Zeit – dort fängt das Kontingent neu an */
const MONTH_START = sql`(date_trunc('month', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin')`;

export async function countProducts(tx: Tx): Promise<number> {
  const [row] = await tx.select({ n: count() }).from(products);
  return row?.n ?? 0;
}

export async function countUsers(tx: Tx): Promise<number> {
  const [members] = await tx.select({ n: count() }).from(memberships);
  const [open] = await tx
    .select({ n: count() })
    .from(invitations)
    .where(
      and(
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, sql`now()`),
      ),
    );
  return (members?.n ?? 0) + (open?.n ?? 0);
}

export async function countOrdersThisMonth(tx: Tx): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(orders)
    .where(and(eq(orders.test, false), gte(orders.createdAt, MONTH_START)));
  return row?.n ?? 0;
}

export async function usage(tx: Tx): Promise<Usage> {
  return {
    products: await countProducts(tx),
    users: await countUsers(tx),
    ordersThisMonth: await countOrdersThisMonth(tx),
  };
}
