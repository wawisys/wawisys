import { and, desc, eq, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { missingInvoiceFields } from "../invoice-rules.js";
import {
  companyProfiles,
  jobs,
  legalPages,
  orders,
  products,
  memberships,
  shippingZones,
  shops,
  user,
  variants,
  withdrawals,
} from "../schema/index.js";
import { onlineUsable } from "../online-payment.js";
import { PLANS } from "../plans.js";
import { tenantBilling } from "./billing.js";
import { getPaymentAccount, mollieUsable } from "./payments.js";

/* Rechtstexte und Prüfliste für den Livegang. Alle Funktionen erwarten withTenant. */

export type LegalPageKind = (typeof legalPages.$inferSelect)["kind"];

export const LEGAL_PAGE_KINDS = ["imprint", "terms", "withdrawal", "privacy"] as const;

/** Mindestlänge, ab der ein frei geschriebener Text als „befüllt“ gilt */
export const LEGAL_MIN_LENGTH = 200;

export async function getLegalPages(tx: Tx): Promise<Record<LegalPageKind, string>> {
  const rows = await tx.select().from(legalPages);
  const result = { imprint: "", terms: "", withdrawal: "", privacy: "" };
  for (const row of rows) result[row.kind] = row.content;
  return result;
}

export async function saveLegalPage(
  tx: Tx,
  tenantId: string,
  kind: LegalPageKind,
  content: string,
): Promise<void> {
  await tx
    .insert(legalPages)
    .values({ tenantId, kind, content })
    .onConflictDoUpdate({
      target: [legalPages.tenantId, legalPages.kind],
      set: { content, updatedAt: sql`now()` },
    });
}

export interface ReadinessItem {
  key: string;
  label: string;
  done: boolean;
  /** Pflicht für den Livegang; sonst nur Empfehlung */
  required: boolean;
  hint: string;
  href: string;
}

/** Was vor dem Livegang erledigt sein muss (Konzept: ohne Pflichtseiten kein Livegang) */
export async function shopReadiness(tx: Tx): Promise<ReadinessItem[]> {
  const [company] = await tx.select().from(companyProfiles);
  const pages = await getLegalPages(tx);
  const [zones] = await tx.select({ n: sql<number>`count(*)::int` }).from(shippingZones);
  const mollie = await getPaymentAccount(tx, "mollie");
  const paypal = await getPaymentAccount(tx, "paypal");
  const stripe = await getPaymentAccount(tx, "stripe");
  const [stocked] = await tx
    .select({ n: sql<number>`count(distinct ${products.id})::int` })
    .from(products)
    .innerJoin(variants, eq(variants.productId, products.id))
    .where(
      sql`${products.active} and exists (select 1 from stock_levels s where s.variant_id = ${variants.id} and s.on_hand > 0)`,
    );
  const billing = await tenantBilling(tx);
  const plan = billing.current ? PLANS.find((p) => p.id === billing.current?.plan) : null;
  const missing = missingInvoiceFields(company ?? null);
  const filled = (kind: LegalPageKind) => pages[kind].trim().length >= LEGAL_MIN_LENGTH;
  return [
    {
      // Kein Shop ohne bezahltes Abo (Len, 27.10.); interne Firmen (Demo) brauchen keins
      key: "plan",
      label: "Abo-Tarif abgeschlossen",
      done: billing.internal || billing.current !== null,
      required: true,
      hint: billing.internal
        ? "Interne Firma, ohne Abo."
        : billing.current
          ? `${plan?.name ?? "Abo"} aktiv.`
          : "Start oder Shop, monatlich oder jährlich über PayPal – ohne Abo lässt sich der Shop nicht eröffnen.",
      href: "/einstellungen/tarif",
    },
    {
      key: "company",
      label: "Firmenprofil mit Anschrift, E-Mail und Steuernummer/USt-ID",
      done: missing.length === 0 && Boolean(company?.email?.trim()),
      required: true,
      hint:
        missing.length > 0
          ? `Es fehlt: ${missing.join(", ")}.`
          : !company?.email?.trim()
            ? "Es fehlt: E-Mail-Adresse."
            : "Daraus entstehen Impressum und Rechnungen.",
      href: "/einstellungen/firma",
    },
    {
      key: "terms",
      label: "AGB",
      done: filled("terms"),
      required: true,
      hint: "Eigener Text, z. B. von Händlerbund oder IT-Recht Kanzlei.",
      href: "/einstellungen/rechtstexte#terms",
    },
    {
      key: "withdrawal",
      label: "Widerrufsbelehrung mit Muster-Widerrufsformular",
      done: filled("withdrawal"),
      required: true,
      hint: "Das gesetzliche Muster lässt sich mit deinen Firmendaten einsetzen.",
      href: "/einstellungen/rechtstexte#withdrawal",
    },
    {
      key: "privacy",
      label: "Datenschutzerklärung",
      done: filled("privacy"),
      required: true,
      hint: "Eigener Text; die Seite listet, was der Shop technisch tut.",
      href: "/einstellungen/rechtstexte#privacy",
    },
    {
      key: "shipping",
      label: "Mindestens eine Versandzone",
      done: (zones?.n ?? 0) > 0,
      required: true,
      hint: "Daraus entsteht die Seite „Versand & Zahlung“.",
      href: "/einstellungen/versand",
    },
    {
      key: "payment",
      label: "Zahlart für echtes Geld (Vorkasse, Mollie, PayPal oder Stripe live)",
      done:
        Boolean(company?.iban?.trim()) ||
        mollieUsable(mollie, true) ||
        onlineUsable(paypal, true) ||
        onlineUsable(stripe, true),
      required: true,
      hint: "Vorkasse braucht eine IBAN im Firmenprofil; Mollie ein für echtes Geld freigeschaltetes Konto; PayPal oder Stripe einen Live-Zugang.",
      href: "/einstellungen/zahlung",
    },
    {
      key: "products",
      label: "Aktive Artikel mit Bestand",
      done: (stocked?.n ?? 0) > 0,
      required: false,
      hint: "Ohne Bestand kann niemand bestellen.",
      href: "/artikel",
    },
  ];
}

/** Shop öffnen oder schließen. Öffnen nur, wenn alle Pflichtpunkte erledigt sind. */
export async function setShopLive(tx: Tx, live: boolean): Promise<ReadinessItem[] | null> {
  if (live) {
    const open = (await shopReadiness(tx)).filter((i) => i.required && !i.done);
    if (open.length > 0) return open;
  }
  await tx.update(shops).set({ status: live ? "live" : "draft", updatedAt: new Date() });
  return null;
}

/** Geöffneten Shop in Suchmaschinen aufnehmen oder auf jeder Seite noindex setzen */
export async function setShopIndexing(tx: Tx, searchIndexing: boolean): Promise<void> {
  await tx.update(shops).set({ searchIndexing, updatedAt: new Date() });
}

/** Körbe aller Tenants, die seit `days` Tagen unverändert sind (SECURITY DEFINER, Worker) */
export async function deleteStaleCarts(db: Executor, days = 30): Promise<number> {
  const result = await db.execute<{ delete_stale_carts: number }>(
    sql`select delete_stale_carts(${days})`,
  );
  return Number(result[0]?.delete_stale_carts ?? 0);
}

export type Withdrawal = typeof withdrawals.$inferSelect;

export interface WithdrawalInput {
  name: string;
  contract: string;
  email: string;
  details: string;
}

/**
 * Widerruf über die Widerrufsfunktion speichern (§ 356a BGB). Passt die Angabe zu einer
 * Bestellung (Nummer und E-Mail), wird sie zugeordnet. Eingangsbestätigung an den Kunden und
 * Hinweis an den Händler gehen als Mail-Jobs raus – der Worker schickt sie sofort.
 */
export async function createWithdrawal(
  tx: Tx,
  tenantId: string,
  input: WithdrawalInput,
): Promise<Withdrawal> {
  const email = input.email.trim().toLowerCase();
  const number = Number(/\d{3,9}/.exec(input.contract)?.[0] ?? Number.NaN);
  const [order] = Number.isFinite(number)
    ? await tx
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.number, number), eq(orders.email, email)))
    : [];
  const [withdrawal] = await tx
    .insert(withdrawals)
    .values({
      tenantId,
      orderId: order?.id ?? null,
      name: input.name.trim(),
      contract: input.contract.trim(),
      email,
      details: input.details.trim(),
    })
    .returning();
  await tx.insert(jobs).values(
    ["withdrawal_confirmation", "withdrawal_notification"].map((template) => ({
      tenantId,
      type: "mail",
      status: "queued" as const,
      payload: { template, withdrawalId: withdrawal!.id },
    })),
  );
  return withdrawal!;
}

export async function getWithdrawal(tx: Tx, id: string): Promise<Withdrawal | null> {
  const [row] = await tx.select().from(withdrawals).where(eq(withdrawals.id, id));
  return row ?? null;
}

export async function listWithdrawals(
  tx: Tx,
  options: { orderId?: string; limit?: number } = {},
): Promise<Withdrawal[]> {
  return tx
    .select()
    .from(withdrawals)
    .where(options.orderId ? eq(withdrawals.orderId, options.orderId) : undefined)
    .orderBy(desc(withdrawals.receivedAt))
    .limit(options.limit ?? 100);
}

/** Für die Widerruf-Mails: Widerruf, Shop, Firma, Bestellnummer und Adresse des Inhabers */
export async function getWithdrawalMailContext(tx: Tx, id: string) {
  const withdrawal = await getWithdrawal(tx, id);
  if (!withdrawal) return null;
  const [shop] = await tx.select({ name: shops.name, slug: shops.slug }).from(shops);
  const [company] = await tx.select().from(companyProfiles);
  const [owner] = await tx
    .select({ email: user.email })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.role, "owner"))
    .limit(1);
  const [order] = withdrawal.orderId
    ? await tx
        .select({ id: orders.id, number: orders.number })
        .from(orders)
        .where(eq(orders.id, withdrawal.orderId))
    : [];
  return {
    withdrawal,
    shop: shop!,
    company: company ?? null,
    order: order ?? null,
    ownerEmail: owner?.email ?? null,
  };
}
