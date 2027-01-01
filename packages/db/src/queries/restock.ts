import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { variantLabel } from "../catalog-rules.js";
import { jobs, products, restockAlerts, shops, stockLevels, variants } from "../schema/index.js";
import { setStockSql } from "./sets.js";
import { membersOnlyProduct } from "./storefront.js";

/*
 * Mail „Wieder da“ (Sprint C15). Ablauf: Kunde trägt sich an einer ausverkauften Variante ein →
 * bestätigt per Mail-Link → sobald wieder Ware da ist, reiht der Worker genau eine Mail ein →
 * nach dem Versand ist die Adresse gelöscht. Alle Funktionen mit `Tx` erwarten withTenant.
 */

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const DAY = 86_400_000;

/** So lange gilt der Link in der Bestätigungsmail (wie in `delete_stale_restock_alerts`) */
export const RESTOCK_CONFIRM_DAYS = 7;
/** So lange warten wir auf Ware, danach wird der Eintrag gelöscht */
export const RESTOCK_MAX_MONTHS = 12;
/** Höchstens so viele Bestätigungsmails je Adresse und Tag – schützt fremde Postfächer */
export const RESTOCK_CONFIRMS_PER_DAY = 5;
/** So viele Mails reiht ein Lauf je Firma höchstens ein */
const BATCH = 200;

/** Einwilligungstext am Formular; „Datenschutzerklärung“ folgt dort als Link */
export function restockConsent(company: string): string {
  return `${company} darf mir einmal eine E-Mail schicken, sobald dieser Artikel wieder da ist. Danach wird meine Adresse gelöscht, spätestens nach ${RESTOCK_MAX_MONTHS} Monaten. Austragen kann ich mich jederzeit über den Link in der Bestätigungsmail.`;
}

/**
 * Baustein für die Datenschutzerklärung des Händlers. LEGAL_TODO: anwaltlich prüfen lassen.
 */
export const RESTOCK_PRIVACY_TEXT = `Benachrichtigung „Wieder da“

Wenn du dich bei einem ausverkauften Artikel einträgst, verwenden wir deine E-Mail-Adresse, um dir einmal Bescheid zu geben, sobald der Artikel wieder lieferbar ist. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).

Du bekommst zuerst eine E-Mail mit einem Link, mit dem du deine Adresse bestätigst. Unbestätigte Einträge löschen wir nach ${RESTOCK_CONFIRM_DAYS} Tagen. Wir speichern den Artikel, den Zeitpunkt der Eintragung und der Bestätigung und den Wortlaut der Einwilligung.

Nach der Benachrichtigung löschen wir den Eintrag, spätestens nach ${RESTOCK_MAX_MONTHS} Monaten. Du kannst die Einwilligung jederzeit widerrufen, indem du dich über den Link in der Bestätigungsmail austrägst.

Der Versand läuft über wawisys, unseren Dienstleister für Shop und Warenwirtschaft, als Auftragsverarbeiter (Art. 28 DSGVO).`;

/** Lieferbarer Bestand einer Variante: Sets aus ihren Inhalten, sonst Shop-Bestand */
const available = sql<number>`case when ${products.isSet} then ${setStockSql(sql`${variants.id}`)}
  else coalesce(${stockLevels.onHand}, 0) end`;

/* ------------------------------------- Einstellung ------------------------------------- */

export async function restockAlertsEnabled(tx: Tx): Promise<boolean> {
  const [row] = await tx.select({ on: shops.restockAlerts }).from(shops).limit(1);
  return row?.on ?? false;
}

export async function setRestockAlertsEnabled(tx: Tx, on: boolean): Promise<void> {
  await tx.update(shops).set({ restockAlerts: on, updatedAt: new Date() });
}

/* ---------------------------------------- Shop ---------------------------------------- */

/**
 * Eintragen. `"ok"` verrät nicht, ob die Adresse schon wartet oder das Tageslimit erreicht ist;
 * `"available"` = inzwischen wieder lieferbar; `"gone"` = ausgeschaltet oder nicht (so) im Shop.
 */
export async function requestRestockAlert(
  tx: Tx,
  tenantId: string,
  input: { variantId: string; email: string; consentText: string; member: boolean },
  now = new Date(),
): Promise<"ok" | "available" | "gone"> {
  if (!(await restockAlertsEnabled(tx))) return "gone";
  const [item] = await tx
    .select({ stock: available, membersOnly: membersOnlyProduct })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(
      and(
        eq(variants.id, input.variantId),
        eq(products.active, true),
        isNull(products.box),
        sql`${products.delivery} <> 'none'`,
      ),
    );
  if (!item || (item.membersOnly && !input.member)) return "gone";
  if (item.stock > 0) return "available";

  const email = input.email.trim().toLowerCase();
  const dayAgo = new Date(now.getTime() - DAY);
  const [existing] = await tx
    .select()
    .from(restockAlerts)
    .where(and(eq(restockAlerts.variantId, input.variantId), eq(restockAlerts.email, email)));
  // Wartet schon, oder die Bestätigungsmail ist noch frisch: keine weitere Mail
  if (existing && !existing.notifiedAt && (existing.confirmedAt || existing.confirmSentAt > dayAgo))
    return "ok";
  const [recent] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(restockAlerts)
    .where(and(eq(restockAlerts.email, email), gt(restockAlerts.confirmSentAt, dayAgo)));
  if ((recent?.n ?? 0) >= RESTOCK_CONFIRMS_PER_DAY) return "ok";

  const token = randomBytes(24).toString("base64url");
  const values = {
    consentText: input.consentText,
    tokenHash: hashToken(token),
    confirmSentAt: now,
    confirmedAt: null,
    notifiedAt: null,
  };
  const [row] = await tx
    .insert(restockAlerts)
    .values({ tenantId, variantId: input.variantId, email, createdAt: now, ...values })
    .onConflictDoUpdate({ target: [restockAlerts.variantId, restockAlerts.email], set: values })
    .returning({ id: restockAlerts.id });
  await tx.insert(jobs).values({
    tenantId,
    type: "mail",
    status: "queued",
    payload: { template: "restock_confirm", alertId: row!.id, token },
  });
  return "ok";
}

export interface RestockAlertView {
  id: string;
  email: string;
  confirmed: boolean;
  /** Artikel mit Variante, z. B. „T-Shirt (M / Blau)“ */
  title: string;
  /** Pfad im Shop mit vorgewählter Variante */
  path: string;
  stock: number;
  active: boolean;
}

async function findAlert(tx: Tx, where: SQL): Promise<RestockAlertView | null> {
  const [row] = await tx
    .select({
      id: restockAlerts.id,
      email: restockAlerts.email,
      confirmedAt: restockAlerts.confirmedAt,
      title: products.title,
      slug: products.slug,
      options: products.options,
      active: products.active,
      sku: variants.sku,
      optionValues: variants.optionValues,
      stock: available,
    })
    .from(restockAlerts)
    .innerJoin(variants, eq(variants.id, restockAlerts.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(where);
  if (!row) return null;
  const label = variantLabel(row.optionValues, row.options);
  return {
    id: row.id,
    email: row.email,
    confirmed: row.confirmedAt !== null,
    title: label ? `${row.title} (${label})` : row.title,
    path: `/produkt/${row.slug}?variante=${encodeURIComponent(row.sku)}`,
    stock: row.stock,
    active: row.active,
  };
}

/** Eintrag zum Link; null, wenn ungültig, abgelaufen, ausgetragen oder schon benachrichtigt */
export async function restockAlertForToken(
  tx: Tx,
  token: string,
  now = new Date(),
): Promise<RestockAlertView | null> {
  const fresh = new Date(now.getTime() - RESTOCK_CONFIRM_DAYS * DAY);
  return findAlert(
    tx,
    and(
      eq(restockAlerts.tokenHash, hashToken(token)),
      isNull(restockAlerts.notifiedAt),
      sql`(${restockAlerts.confirmedAt} is not null or ${restockAlerts.confirmSentAt} > ${fresh.toISOString()})`,
    )!,
  );
}

/** Bestätigen per Knopf; false, wenn der Link nicht (mehr) gilt */
export async function confirmRestockAlert(
  tx: Tx,
  token: string,
  now = new Date(),
): Promise<boolean> {
  const found = await restockAlertForToken(tx, token, now);
  if (!found) return false;
  if (!found.confirmed)
    await tx
      .update(restockAlerts)
      .set({ confirmedAt: now })
      .where(and(eq(restockAlerts.id, found.id), isNull(restockAlerts.confirmedAt)));
  return true;
}

/** Austragen: der Eintrag samt Adresse ist weg; unbekannte Links verraten nichts */
export async function cancelRestockAlert(tx: Tx, token: string): Promise<void> {
  await tx.delete(restockAlerts).where(eq(restockAlerts.tokenHash, hashToken(token)));
}

/** Kunde gelöscht oder Konto geschlossen: seine Einträge gehen mit */
export async function deleteRestockAlertsOf(tx: Tx, email: string): Promise<void> {
  await tx.delete(restockAlerts).where(eq(restockAlerts.email, email.trim().toLowerCase()));
}

/* --------------------------------------- Versand --------------------------------------- */

/** Firmen mit wartenden Einträgen (SECURITY DEFINER, nur IDs) */
export async function restockAlertTenants(db: Executor): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(sql`select restock_alert_tenants() as id`);
  return rows.map((r) => r.id);
}

/**
 * Wartende Einträge, deren Artikel wieder lieferbar ist, einreihen – älteste zuerst. Die Markierung
 * `notifiedAt` steht in derselben Transaktion wie der Job, deshalb gibt es nie zwei Mails.
 */
export async function queueRestockMails(
  tx: Tx,
  tenantId: string,
  now = new Date(),
): Promise<number> {
  const due = await tx
    .select({ id: restockAlerts.id })
    .from(restockAlerts)
    .innerJoin(variants, eq(variants.id, restockAlerts.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(
      and(
        isNotNull(restockAlerts.confirmedAt),
        isNull(restockAlerts.notifiedAt),
        eq(products.active, true),
        sql`${available} > 0`,
      ),
    )
    .orderBy(restockAlerts.confirmedAt)
    .limit(BATCH);
  if (due.length === 0) return 0;
  const marked = await tx
    .update(restockAlerts)
    .set({ notifiedAt: now })
    .where(
      and(
        inArray(
          restockAlerts.id,
          due.map((d) => d.id),
        ),
        isNull(restockAlerts.notifiedAt),
      ),
    )
    .returning({ id: restockAlerts.id });
  if (marked.length > 0)
    await tx.insert(jobs).values(
      marked.map(({ id }) => ({
        tenantId,
        type: "mail" as const,
        status: "queued" as const,
        payload: { template: "restock_available", alertId: id },
      })),
    );
  return marked.length;
}

export async function restockMailContext(tx: Tx, id: string): Promise<RestockAlertView | null> {
  return findAlert(tx, eq(restockAlerts.id, id));
}

/** Nach dem Versand: Eintrag und Adresse löschen */
export async function finishRestockAlert(tx: Tx, id: string): Promise<void> {
  await tx.delete(restockAlerts).where(eq(restockAlerts.id, id));
}

/** Zwischen Einreihen und Versand wieder ausverkauft: weiter warten */
export async function resumeRestockAlert(tx: Tx, id: string): Promise<void> {
  await tx.update(restockAlerts).set({ notifiedAt: null }).where(eq(restockAlerts.id, id));
}

export async function deleteStaleRestockAlerts(db: Executor): Promise<number> {
  const rows = await db.execute<{ n: number }>(sql`select delete_stale_restock_alerts() as n`);
  return Number(rows[0]?.n ?? 0);
}

/* ---------------------------------------- Admin ---------------------------------------- */

/** So viele warten je Variante (bestätigt, noch nicht benachrichtigt) – nur Anzahlen */
export async function restockWaiting(tx: Tx, variantIds: string[]): Promise<Map<string, number>> {
  if (variantIds.length === 0) return new Map();
  const rows = await tx
    .select({ id: restockAlerts.variantId, n: sql<number>`count(*)::int` })
    .from(restockAlerts)
    .where(
      and(
        inArray(restockAlerts.variantId, variantIds),
        isNotNull(restockAlerts.confirmedAt),
        isNull(restockAlerts.notifiedAt),
      ),
    )
    .groupBy(restockAlerts.variantId);
  return new Map(rows.map((r) => [r.id, r.n]));
}
