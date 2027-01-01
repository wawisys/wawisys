import { and, desc, eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { hashPassword, verifyPassword } from "../passwords.js";
import {
  customers,
  jobs,
  orderItems,
  orders,
  subscriptionContracts,
  wishlists,
  type Address,
} from "../schema/index.js";
import { createCustomer } from "./customers.js";
import { deleteRestockAlertsOf } from "./restock.js";
import {
  createPortalToken,
  endOtherPortalSessions,
  openPortalSession,
  PORTAL_LINK_MINUTES,
} from "./subscription-portal.js";

/*
 * Kundenkonto im Shop (Sprint C11). Angemeldet wird mit E-Mail und Passwort; der Link per Mail
 * bleibt als Alternative, zum Anlegen des Kontos und für „Passwort vergessen“. Die Sitzung ist
 * dieselbe wie im Abo-Portal (S4, 30 Tage). Das Konto ist der Kunde mit dieser Adresse
 * (`customers`), es zeigt alle Bestellungen der Adresse im Shop. Alle Funktionen erwarten
 * withTenant.
 */

export const ACCOUNT_LINK_MAIL = "customer_account_link";

/** Nach einer Anmeldung per Link so lange ein neues Passwort ohne das alte (Passwort vergessen) */
export const PASSWORD_RESET_MINUTES = 30;

export class AccountError extends Error {}

/** Wie im Admin (Better Auth): 10 bis 128 Zeichen */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

/** Deutsche Fehlermeldung zur Länge oder null */
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN)
    return `Das Passwort braucht mindestens ${PASSWORD_MIN} Zeichen.`;
  if (password.length > PASSWORD_MAX)
    return `Das Passwort darf höchstens ${PASSWORD_MAX} Zeichen haben.`;
  return null;
}

/**
 * Für unbekannte Adressen derselbe Rechenaufwand, damit die Antwortzeit nicht verrät, wer ein
 * Konto hat. Gültiges Argon2id-Format, passt zu keinem Passwort.
 */
const DUMMY_HASH = `$argon2id$v=19$m=65536,t=3,p=1$${"A".repeat(22)}$${"A".repeat(43)}`;

const normalize = (email: string) => email.trim().toLowerCase();

/**
 * Anmeldelink fürs Konto per Mail – an jede Adresse, denn so entsteht auch ein neues Konto. Die
 * Bremse gegen Mail-Flut liegt in der Storefront. Nur der Hash bleibt in der Datenbank.
 */
export async function requestAccountLink(
  tx: Tx,
  tenantId: string,
  email: string,
  now = new Date(),
): Promise<void> {
  const token = await createPortalToken(tx, tenantId, email, PORTAL_LINK_MINUTES, now);
  await tx.insert(jobs).values({
    tenantId,
    type: "mail",
    status: "queued",
    payload: { template: ACCOUNT_LINK_MAIL, email: normalize(email), token },
  });
}

/**
 * Mit Passwort anmelden. Gibt das Geheimnis der neuen Sitzung zurück oder null – unbekannte
 * Adresse und falsches Passwort sind von außen nicht zu unterscheiden (auch nicht an der Zeit).
 */
export async function loginWithPassword(
  tx: Tx,
  tenantId: string,
  email: string,
  password: string,
  now = new Date(),
): Promise<string | null> {
  const [row] = await tx
    .select({ hash: customers.passwordHash })
    .from(customers)
    .where(eq(customers.email, normalize(email)));
  const ok = await verifyPassword({ hash: row?.hash ?? DUMMY_HASH, password });
  if (!ok || !row?.hash) return null;
  return openPortalSession(tx, tenantId, email, now, "password");
}

export interface Account {
  email: string;
  customerId: string | null;
  number: number | null;
  firstName: string;
  lastName: string;
  company: string | null;
  phone: string | null;
  billingAddress: Address | null;
  /** null = wie Rechnungsadresse */
  shippingAddress: Address | null;
  hasPassword: boolean;
  passwordSetAt: Date | null;
  /** Abos zur Adresse (Link „Meine Abos“) */
  subscriptions: number;
}

/** Konto zur angemeldeten Adresse – auch ohne Kundendatensatz (dann leer) */
export async function getAccount(tx: Tx, email: string): Promise<Account> {
  const address = normalize(email);
  const [customer] = await tx.select().from(customers).where(eq(customers.email, address));
  const [subs] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(subscriptionContracts)
    .where(sql`lower(${subscriptionContracts.email}) = ${address}`);
  return {
    email: address,
    customerId: customer?.id ?? null,
    number: customer?.number ?? null,
    firstName: customer?.firstName ?? "",
    lastName: customer?.lastName ?? "",
    company: customer?.company ?? null,
    phone: customer?.phone ?? null,
    billingAddress: customer?.billingAddress ?? null,
    shippingAddress: customer?.shippingAddress ?? null,
    hasPassword: Boolean(customer?.passwordHash),
    passwordSetAt: customer?.passwordSetAt ?? null,
    subscriptions: subs?.n ?? 0,
  };
}

/** Kunde zur Adresse holen oder anlegen (die Adresse ist durch Link oder Passwort bestätigt) */
async function ensureCustomer(tx: Tx, tenantId: string, email: string): Promise<string> {
  const address = normalize(email);
  const [existing] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.email, address));
  if (existing) return existing.id;
  const created = await createCustomer(tx, tenantId, {
    email: address,
    firstName: "",
    lastName: "",
    company: null,
    phone: null,
    billingAddress: null,
    shippingAddress: null,
    note: "",
  });
  return created.id;
}

/**
 * Kunde zum angemeldeten Konto (Merkliste, C13): `create` legt ihn an, wenn es zur Adresse noch
 * keinen gibt – sonst null.
 */
export async function accountCustomerId(
  tx: Tx,
  tenantId: string,
  email: string,
  create = false,
): Promise<string | null> {
  if (create) return ensureCustomer(tx, tenantId, email);
  const [row] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.email, normalize(email)));
  return row?.id ?? null;
}

export interface PasswordChange {
  password: string;
  /** Altes Passwort – nötig, wenn schon eins gesetzt ist, außer direkt nach einem Anmeldelink */
  current?: string;
  /** Sitzung, die angemeldet bleibt; alle anderen der Adresse enden */
  session: string;
  /** Art und Beginn dieser Sitzung (`portalSessionInfo`) */
  method: string;
  sessionStartedAt: Date;
}

/** Passwort festlegen oder ändern. Wirft AccountError mit deutscher Meldung. */
export async function setAccountPassword(
  tx: Tx,
  tenantId: string,
  email: string,
  change: PasswordChange,
  now = new Date(),
): Promise<void> {
  const problem = passwordProblem(change.password);
  if (problem) throw new AccountError(problem);
  const id = await ensureCustomer(tx, tenantId, email);
  const [row] = await tx
    .select({ hash: customers.passwordHash })
    .from(customers)
    .where(eq(customers.id, id))
    .for("update");
  const freshLink =
    change.method === "link" &&
    now.getTime() - change.sessionStartedAt.getTime() <= PASSWORD_RESET_MINUTES * 60_000;
  if (row?.hash && !freshLink) {
    if (!change.current || !(await verifyPassword({ hash: row.hash, password: change.current }))) {
      throw new AccountError("Das bisherige Passwort stimmt nicht.");
    }
  }
  await tx
    .update(customers)
    .set({ passwordHash: await hashPassword(change.password), passwordSetAt: now, updatedAt: now })
    .where(eq(customers.id, id));
  await endOtherPortalSessions(tx, email, change.session);
}

export interface AccountProfile {
  firstName: string;
  lastName: string;
  company: string | null;
  phone: string | null;
  billingAddress: Address | null;
  shippingAddress: Address | null;
}

/** Name und Adressen speichern – die Kasse füllt sie dann vor */
export async function saveAccountProfile(
  tx: Tx,
  tenantId: string,
  email: string,
  profile: AccountProfile,
): Promise<void> {
  const id = await ensureCustomer(tx, tenantId, email);
  await tx
    .update(customers)
    .set({ ...profile, updatedAt: new Date() })
    .where(eq(customers.id, id));
}

/** Konto schließen: Passwort weg, alle Sitzungen enden. Bestellungen und Rechnungen bleiben (Aufbewahrung). */
export async function closeAccount(tx: Tx, email: string): Promise<void> {
  const closed = await tx
    .update(customers)
    .set({ passwordHash: null, passwordSetAt: null, updatedAt: new Date() })
    .where(eq(customers.email, normalize(email)))
    .returning({ id: customers.id });
  // Merkliste (C13) gehört zum Konto, nicht zu den aufzubewahrenden Unterlagen
  if (closed[0]) await tx.delete(wishlists).where(eq(wishlists.customerId, closed[0].id));
  // Mail „Wieder da“ (C15): wartende Einträge ebenso
  await deleteRestockAlertsOf(tx, email);
  await endOtherPortalSessions(tx, email, null);
}

export interface AccountOrder {
  number: number;
  createdAt: Date;
  status: "new" | "paid" | "shipped" | "cancelled";
  total: number;
  test: boolean;
  statusToken: string;
  items: number;
}

/** Bestellungen der Adresse in diesem Shop, neueste zuerst (auch frühere Gastbestellungen) */
export async function listAccountOrders(
  tx: Tx,
  shopId: string,
  email: string,
  limit = 50,
): Promise<AccountOrder[]> {
  return tx
    .select({
      number: orders.number,
      createdAt: orders.createdAt,
      status: orders.status,
      total: orders.total,
      test: orders.test,
      statusToken: orders.statusToken,
      // Spalten ausdrücklich mit Tabelle, sonst greift order_items.id in der Unterabfrage
      items: sql<number>`(select coalesce(sum(oi.quantity), 0)::int from ${orderItems} oi where oi.order_id = "orders"."id")`,
    })
    .from(orders)
    .where(and(eq(orders.shopId, shopId), sql`lower(${orders.email}) = ${normalize(email)}`))
    .orderBy(desc(orders.createdAt))
    .limit(limit);
}
