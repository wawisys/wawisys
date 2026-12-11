import { createHash, randomBytes } from "node:crypto";
import { and, count, desc, eq, gt, ilike, sql, type SQL } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { jobs, newsletterSubscribers } from "../schema/index.js";

/*
 * Newsletter-Anmeldung mit Double-Opt-in (W4, docs/NEWSLETTER.md). Die Storefront legt die
 * Anmeldung an und stellt die Bestätigungs-Mail als Job ein; der Worker im Admin verschickt sie
 * und löscht das Token danach aus dem Job. Gespeichert ist nur der Hash des Bestätigungs-Tokens.
 */

export const NEWSLETTER_CONFIRM_DAYS = 7;
/** Unbestätigte Anmeldungen löscht der Worker nach dieser Frist */
export const NEWSLETTER_PENDING_DAYS = 30;
/** Höchstens eine Bestätigungs-Mail je Adresse in diesem Abstand */
export const NEWSLETTER_RESEND_HOURS = 24;
export const NEWSLETTER_MAIL_JOB_TEMPLATE = "newsletter_confirm";

export const NEWSLETTER_STATUS = {
  pending: "Unbestätigt",
  subscribed: "Angemeldet",
  unsubscribed: "Abgemeldet",
} as const;
export type NewsletterStatus = keyof typeof NEWSLETTER_STATUS;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(24).toString("base64url");
export const normalizeNewsletterEmail = (email: string) => email.trim().toLowerCase();

/** Einwilligungstext am Anmeldeformular; danach folgt der Satz mit dem Link zur Datenschutzerklärung */
export function defaultNewsletterConsent(company: string): string {
  return `Ich möchte den Newsletter von ${company} mit Neuheiten und Angeboten per E-Mail erhalten. Die Einwilligung kann ich jederzeit über den Link in jeder Mail widerrufen.`;
}

/** Satz nach dem Einwilligungstext; „Datenschutzerklärung“ ist im Shop ein Link */
export const NEWSLETTER_PRIVACY_NOTE = "Mehr dazu in der Datenschutzerklärung.";

export interface NewsletterSignup {
  email: string;
  /** Text, wie er am Formular stand (Nachweis) */
  consentText: string;
  /** Pfad der Seite */
  source: string;
  ip: string | null;
}

/**
 * Anmelden. Antwortet absichtlich nicht, ob es die Adresse schon gab: „sent“ heißt nur, dass eine
 * Bestätigungs-Mail eingestellt wurde. Angemeldete bekommen keine neue Mail, eine Adresse höchstens
 * eine Mail je NEWSLETTER_RESEND_HOURS. Wer sich abgemeldet hatte, braucht eine neue Bestätigung.
 */
export async function subscribeNewsletter(
  tx: Tx,
  tenantId: string,
  input: NewsletterSignup,
  now = new Date(),
): Promise<"sent" | "skipped"> {
  const email = normalizeNewsletterEmail(input.email);
  const [existing] = await tx
    .select()
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.email, email))
    .for("update");
  if (existing?.status === "subscribed") return "skipped";
  if (
    existing?.confirmSentAt &&
    now.getTime() - existing.confirmSentAt.getTime() < NEWSLETTER_RESEND_HOURS * 3_600_000
  )
    return "skipped";

  const token = newToken();
  const confirm = {
    status: "pending",
    consentText: input.consentText,
    source: input.source.slice(0, 300),
    signupIp: input.ip,
    confirmIp: null,
    confirmTokenHash: hash(token),
    confirmExpiresAt: new Date(now.getTime() + NEWSLETTER_CONFIRM_DAYS * 86_400_000),
    confirmSentAt: now,
  };
  const [row] = existing
    ? await tx
        .update(newsletterSubscribers)
        .set(confirm)
        .where(eq(newsletterSubscribers.id, existing.id))
        .returning({ id: newsletterSubscribers.id })
    : await tx
        .insert(newsletterSubscribers)
        .values({ tenantId, email, unsubscribeToken: newToken(), createdAt: now, ...confirm })
        .returning({ id: newsletterSubscribers.id });
  await tx.insert(jobs).values({
    tenantId,
    type: "mail",
    status: "queued",
    payload: { template: NEWSLETTER_MAIL_JOB_TEMPLATE, subscriberId: row!.id, token },
  });
  return "sent";
}

/** Bestätigen per Link: nur unbestätigt und nicht abgelaufen. Gibt die Adresse zurück. */
export async function confirmNewsletter(
  tx: Tx,
  token: string,
  ip: string | null,
  now = new Date(),
): Promise<string | null> {
  const [row] = await tx
    .update(newsletterSubscribers)
    .set({
      status: "subscribed",
      confirmedAt: now,
      confirmIp: ip,
      confirmTokenHash: null,
      confirmExpiresAt: null,
      unsubscribedAt: null,
    })
    .where(
      and(
        eq(newsletterSubscribers.confirmTokenHash, hash(token)),
        eq(newsletterSubscribers.status, "pending"),
        gt(newsletterSubscribers.confirmExpiresAt, now),
      ),
    )
    .returning({ email: newsletterSubscribers.email });
  return row?.email ?? null;
}

/** Gilt der Bestätigungslink noch? (Seite vor dem Knopf) */
export async function newsletterConfirmValid(
  tx: Tx,
  token: string,
  now = new Date(),
): Promise<boolean> {
  const [row] = await tx
    .select({ id: newsletterSubscribers.id })
    .from(newsletterSubscribers)
    .where(
      and(
        eq(newsletterSubscribers.confirmTokenHash, hash(token)),
        eq(newsletterSubscribers.status, "pending"),
        gt(newsletterSubscribers.confirmExpiresAt, now),
      ),
    );
  return Boolean(row);
}

/** Adresse zum Abmelde-Link (für die Seite vor dem Knopf) – null, wenn es den Link nicht gibt */
export async function newsletterByUnsubscribeToken(
  tx: Tx,
  token: string,
): Promise<{ email: string; status: NewsletterStatus } | null> {
  const [row] = await tx
    .select({ email: newsletterSubscribers.email, status: newsletterSubscribers.status })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.unsubscribeToken, token));
  return row ? { email: row.email, status: row.status as NewsletterStatus } : null;
}

/** Abmelden per Link. Mehrfaches Abmelden ist kein Fehler. */
export async function unsubscribeNewsletter(
  tx: Tx,
  token: string,
  now = new Date(),
): Promise<boolean> {
  const [row] = await tx
    .select({ id: newsletterSubscribers.id, status: newsletterSubscribers.status })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.unsubscribeToken, token));
  if (!row) return false;
  if (row.status !== "unsubscribed")
    await tx
      .update(newsletterSubscribers)
      .set({
        status: "unsubscribed",
        unsubscribedAt: now,
        confirmTokenHash: null,
        confirmExpiresAt: null,
      })
      .where(eq(newsletterSubscribers.id, row.id));
  return true;
}

/** Daten für die Bestätigungs-Mail (Worker) – null, wenn nicht mehr unbestätigt */
export async function newsletterMailContext(tx: Tx, subscriberId: string) {
  const [row] = await tx
    .select({
      email: newsletterSubscribers.email,
      status: newsletterSubscribers.status,
      unsubscribeToken: newsletterSubscribers.unsubscribeToken,
    })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.id, subscriberId));
  return row?.status === "pending" ? row : null;
}

export type NewsletterSubscriber = typeof newsletterSubscribers.$inferSelect;

export interface NewsletterFilter {
  status?: NewsletterStatus | null;
  q?: string | null;
}

const filterWhere = (f: NewsletterFilter): SQL | undefined =>
  and(
    f.status ? eq(newsletterSubscribers.status, f.status) : undefined,
    f.q?.trim()
      ? ilike(newsletterSubscribers.email, `%${f.q.trim().replace(/[\\%_]/g, "\\$&")}%`)
      : undefined,
  );

/** Liste in der Verwaltung, neueste zuerst */
export async function listNewsletterSubscribers(
  tx: Tx,
  filter: NewsletterFilter = {},
  limit = 200,
): Promise<NewsletterSubscriber[]> {
  return tx
    .select()
    .from(newsletterSubscribers)
    .where(filterWhere(filter))
    .orderBy(desc(newsletterSubscribers.createdAt))
    .limit(limit);
}

export async function newsletterCounts(tx: Tx): Promise<Record<NewsletterStatus, number>> {
  const rows = await tx
    .select({ status: newsletterSubscribers.status, n: count() })
    .from(newsletterSubscribers)
    .groupBy(newsletterSubscribers.status);
  const out: Record<NewsletterStatus, number> = { pending: 0, subscribed: 0, unsubscribed: 0 };
  for (const r of rows) if (r.status in out) out[r.status as NewsletterStatus] = Number(r.n);
  return out;
}

/** Angemeldete für den CSV-Export (nur bestätigte Adressen) */
export async function exportNewsletterSubscribers(tx: Tx) {
  return tx
    .select({
      email: newsletterSubscribers.email,
      createdAt: newsletterSubscribers.createdAt,
      confirmedAt: newsletterSubscribers.confirmedAt,
    })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.status, "subscribed"))
    .orderBy(newsletterSubscribers.confirmedAt);
}

/** Eintrag löschen (Verwaltung) – eine neue Anmeldung ist danach wieder möglich */
export async function deleteNewsletterSubscriber(tx: Tx, id: string): Promise<boolean> {
  const rows = await tx
    .delete(newsletterSubscribers)
    .where(eq(newsletterSubscribers.id, id))
    .returning({ id: newsletterSubscribers.id });
  return rows.length > 0;
}

/** Worker: unbestätigte Anmeldungen nach der Frist löschen (alle Firmen) */
export async function deletePendingNewsletter(
  db: Executor,
  days = NEWSLETTER_PENDING_DAYS,
): Promise<number> {
  const result = await db.execute<{ n: number }>(
    sql`select delete_pending_newsletter(${days}) as n`,
  );
  return Number(result[0]?.n ?? 0);
}

/**
 * Baustein für die Datenschutzerklärung des Händlers (W4). LEGAL_TODO: anwaltlich prüfen lassen,
 * vor allem die Speicherdauer der Nachweise.
 */
export const NEWSLETTER_PRIVACY_TEXT = `Newsletter

Wenn du dich für unseren Newsletter anmeldest, verwenden wir deine E-Mail-Adresse, um dir Neuheiten und Angebote per E-Mail zu schicken. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).

Die Anmeldung erfolgt im Double-Opt-in-Verfahren: Nach der Anmeldung erhältst du eine E-Mail mit einem Link, mit dem du die Anmeldung bestätigst. Erst danach bekommst du den Newsletter. Unbestätigte Anmeldungen löschen wir nach ${NEWSLETTER_PENDING_DAYS} Tagen.

Um nachweisen zu können, dass du eingewilligt hast, speichern wir den Zeitpunkt der Anmeldung und der Bestätigung, die IP-Adresse zu beiden Zeitpunkten, die Seite der Anmeldung und den Wortlaut der Einwilligung (Art. 6 Abs. 1 lit. c und f DSGVO).

Du kannst die Einwilligung jederzeit widerrufen, z. B. über den Abmelde-Link in jeder E-Mail. Nach dem Widerruf schicken wir dir keinen Newsletter mehr. Die Angaben zur Einwilligung bewahren wir als Nachweis auf, solange Ansprüche daraus geltend gemacht werden können (in der Regel drei Jahre ab Ende des Jahres der Abmeldung).

Die Anmeldung und der Versand laufen über wawisys, unseren Dienstleister für Shop und Warenwirtschaft, als Auftragsverarbeiter (Art. 28 DSGVO).`;
