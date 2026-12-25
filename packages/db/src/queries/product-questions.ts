import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray, lt, ne, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  QUESTION_ANSWER_MAX,
  QUESTION_CONFIRM_DAYS,
  reviewDisplayName,
  reviewFlag,
} from "../review-rules.js";
import { jobs, productQuestions, products } from "../schema/index.js";
import { enqueueEvent } from "./webhooks.js";

/*
 * Kundenfragen zum Artikel (Sprint R4, docs/BEWERTUNGEN.md). Ablauf: Kunde fragt auf der
 * Produktseite → bestätigt per Mail-Link → Händler bekommt einen Hinweis und antwortet im Admin
 * → der Fragende bekommt die Antwort per Mail, im Shop steht die Frage mit Antwort. Unbeantwortete
 * Fragen sind nie öffentlich. Alle Funktionen erwarten withTenant.
 */

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const DAY = 86_400_000;
const ANONYMIZED_DOMAIN = "@anonymisiert.invalid";
const isAnonymized = (email: string) => email.endsWith(ANONYMIZED_DOMAIN);

export type QuestionStatus = "open" | "answered" | "hidden";

export class QuestionError extends Error {}

/**
 * Frage aus dem Shop anlegen – unbestätigt, nirgends sichtbar – und die Mail mit dem
 * Bestätigungslink einreihen. Alte, nie bestätigte Fragen werden dabei geräumt.
 */
export async function submitQuestion(
  tx: Tx,
  tenantId: string,
  input: { productId: string; email: string; name: string; question: string },
  now = new Date(),
): Promise<{ id: string }> {
  await tx
    .delete(productQuestions)
    .where(
      and(
        eq(productQuestions.status, "unconfirmed"),
        lt(productQuestions.createdAt, new Date(now.getTime() - QUESTION_CONFIRM_DAYS * DAY)),
      ),
    );
  const token = randomBytes(24).toString("base64url");
  const [row] = await tx
    .insert(productQuestions)
    .values({
      tenantId,
      productId: input.productId,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      question: input.question.trim(),
      confirmTokenHash: hashToken(token),
      createdAt: now,
    })
    .returning({ id: productQuestions.id });
  await tx.insert(jobs).values({
    tenantId,
    type: "mail",
    status: "queued",
    payload: { template: "question_confirm", questionId: row!.id, token },
  });
  return row!;
}

/** Unbestätigte Frage zum Link; null, wenn ungültig oder abgelaufen */
export async function questionForToken(tx: Tx, token: string, now = new Date()) {
  const [row] = await tx
    .select({
      id: productQuestions.id,
      question: productQuestions.question,
      productTitle: products.title,
      productSlug: products.slug,
    })
    .from(productQuestions)
    .innerJoin(products, eq(products.id, productQuestions.productId))
    .where(
      and(
        eq(productQuestions.confirmTokenHash, hashToken(token)),
        eq(productQuestions.status, "unconfirmed"),
        gt(productQuestions.createdAt, new Date(now.getTime() - QUESTION_CONFIRM_DAYS * DAY)),
      ),
    );
  return row ?? null;
}

/**
 * Bestätigen per Knopf: die Frage wartet nun auf die Antwort, der Händler bekommt einen Hinweis.
 * Auffällige Texte (Schimpfwort, Link) bekommen eine Markierung für den Admin.
 */
export async function confirmQuestion(
  tx: Tx,
  token: string,
  now = new Date(),
): Promise<{ productSlug: string } | null> {
  const found = await questionForToken(tx, token, now);
  if (!found) return null;
  const [row] = await tx
    .update(productQuestions)
    .set({
      status: "open",
      flag: reviewFlag(found.question),
      confirmTokenHash: null,
      confirmedAt: now,
    })
    .where(and(eq(productQuestions.id, found.id), eq(productQuestions.status, "unconfirmed")))
    .returning({ tenantId: productQuestions.tenantId });
  if (!row) return null;
  await tx.insert(jobs).values({
    tenantId: row.tenantId,
    type: "mail",
    status: "queued",
    payload: { template: "question_notice", questionId: found.id },
  });
  await enqueueQuestionEvent(tx, row.tenantId, "question.created", found.id);
  return { productSlug: found.productSlug };
}

/* ---------------------------------------- Shop ---------------------------------------- */

export interface PublicQuestion {
  id: string;
  displayName: string;
  question: string;
  answer: string;
  askedAt: Date;
  answeredAt: Date;
}

/** Beantwortete Fragen eines Artikels, zuletzt beantwortete zuerst */
export async function listProductQuestions(
  tx: Tx,
  productId: string,
  limit = 20,
): Promise<PublicQuestion[]> {
  const rows = await tx
    .select()
    .from(productQuestions)
    .where(and(eq(productQuestions.productId, productId), eq(productQuestions.status, "answered")))
    .orderBy(desc(productQuestions.answeredAt), desc(productQuestions.id))
    .limit(limit);
  return rows.map((q) => ({
    id: q.id,
    displayName: reviewDisplayName(q.name),
    question: q.question,
    answer: q.answer ?? "",
    askedAt: q.confirmedAt ?? q.createdAt,
    answeredAt: q.answeredAt ?? q.createdAt,
  }));
}

export async function productQuestionCount(tx: Tx, productId: string): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(productQuestions)
    .where(and(eq(productQuestions.productId, productId), eq(productQuestions.status, "answered")));
  return row?.n ?? 0;
}

/* ---------------------------------------- Admin ---------------------------------------- */

export interface AdminQuestion {
  id: string;
  productId: string;
  productTitle: string;
  productSlug: string;
  name: string;
  email: string;
  question: string;
  status: QuestionStatus;
  answer: string | null;
  answeredAt: Date | null;
  flag: string | null;
  createdAt: Date;
}

export interface AdminQuestionFilter {
  status?: QuestionStatus;
  productId?: string;
  /** Suche in Frage, Antwort, Name und E-Mail */
  query?: string;
  limit?: number;
  offset?: number;
}

/** Bestätigte Fragen, offene zuerst, sonst neueste zuerst */
export async function listQuestions(
  tx: Tx,
  filter: AdminQuestionFilter = {},
): Promise<AdminQuestion[]> {
  const conditions: SQL[] = [
    filter.status
      ? eq(productQuestions.status, filter.status)
      : ne(productQuestions.status, "unconfirmed"),
  ];
  if (filter.productId) conditions.push(eq(productQuestions.productId, filter.productId));
  if (filter.query) {
    const like = `%${filter.query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conditions.push(
      sql`(${productQuestions.question} ilike ${like} or ${productQuestions.answer} ilike ${like} or ${productQuestions.name} ilike ${like} or ${productQuestions.email} ilike ${like})`,
    );
  }
  const rows = await tx
    .select({ q: productQuestions, productTitle: products.title, productSlug: products.slug })
    .from(productQuestions)
    .innerJoin(products, eq(products.id, productQuestions.productId))
    .where(and(...conditions))
    .orderBy(
      sql`${productQuestions.status} = 'open' desc`,
      desc(productQuestions.createdAt),
      desc(productQuestions.id),
    )
    .limit(filter.limit ?? 200)
    .offset(filter.offset ?? 0);
  return rows.map(({ q, productTitle, productSlug }) => ({
    id: q.id,
    productId: q.productId,
    productTitle,
    productSlug,
    name: q.name,
    email: q.email,
    question: q.question,
    status: q.status as QuestionStatus,
    answer: q.answer,
    answeredAt: q.answeredAt,
    flag: q.flag,
    createdAt: q.confirmedAt ?? q.createdAt,
  }));
}

export async function questionStatusCounts(tx: Tx): Promise<Record<QuestionStatus, number>> {
  const rows = await tx
    .select({ status: productQuestions.status, n: sql<number>`count(*)::int` })
    .from(productQuestions)
    .where(ne(productQuestions.status, "unconfirmed"))
    .groupBy(productQuestions.status);
  const counts = { open: 0, answered: 0, hidden: 0 };
  for (const { status, n } of rows) if (status !== "unconfirmed") counts[status] = n;
  return counts;
}

async function confirmedQuestion(tx: Tx, id: string) {
  const [row] = await tx
    .select()
    .from(productQuestions)
    .where(eq(productQuestions.id, id))
    .for("update");
  if (!row || row.status === "unconfirmed") throw new QuestionError("Frage nicht gefunden.");
  return row;
}

/**
 * Antworten, Antwort ändern oder (leer) entfernen – dann ist die Frage wieder offen und nicht mehr
 * im Shop. Mit `notify` bekommt der Fragende die Antwort per Mail (nur bei der ersten Antwort und
 * nicht bei anonymisierten Fragen).
 */
export async function answerQuestion(
  tx: Tx,
  id: string,
  answer: string,
  options: { notify: boolean; now?: Date },
): Promise<"answered" | "removed"> {
  const question = await confirmedQuestion(tx, id);
  const text = answer.trim();
  if (text.length > QUESTION_ANSWER_MAX)
    throw new QuestionError(`Die Antwort darf höchstens ${QUESTION_ANSWER_MAX} Zeichen haben.`);
  if (!text) {
    await tx
      .update(productQuestions)
      .set({ answer: null, answeredAt: null, status: "open" })
      .where(eq(productQuestions.id, id));
    return "removed";
  }
  const first = question.answer === null;
  await tx
    .update(productQuestions)
    .set({
      answer: text,
      answeredAt: question.answeredAt ?? options.now ?? new Date(),
      status: "answered",
      flag: null,
    })
    .where(eq(productQuestions.id, id));
  if (options.notify && first && !isAnonymized(question.email))
    await tx.insert(jobs).values({
      tenantId: question.tenantId,
      type: "mail",
      status: "queued",
      payload: { template: "question_answer", questionId: id },
    });
  if (first) await enqueueQuestionEvent(tx, question.tenantId, "question.answered", id);
  return "answered";
}

/** Verbergen mit sachlichem Grund (Spam, Beleidigung, kein Bezug zum Artikel …) */
export async function hideQuestion(tx: Tx, id: string, reason: string): Promise<void> {
  await confirmedQuestion(tx, id);
  if (!reason.trim()) throw new QuestionError("Bitte einen Grund angeben.");
  await tx
    .update(productQuestions)
    .set({ status: "hidden", flag: reason.trim() })
    .where(eq(productQuestions.id, id));
}

/** Verborgene Frage wieder zeigen: mit Antwort im Shop, sonst offen */
export async function restoreQuestion(tx: Tx, id: string): Promise<void> {
  const question = await confirmedQuestion(tx, id);
  await tx
    .update(productQuestions)
    .set({ status: question.answer ? "answered" : "open", flag: null })
    .where(eq(productQuestions.id, id));
}

export async function deleteQuestion(tx: Tx, id: string): Promise<void> {
  await confirmedQuestion(tx, id);
  await tx.delete(productQuestions).where(eq(productQuestions.id, id));
}

/* ---------------------------------------- Mails ---------------------------------------- */

/** Bestätigungsmail; null, wenn die Frage nicht mehr wartet */
export async function questionMailContext(tx: Tx, id: string) {
  const [row] = await tx
    .select({
      email: productQuestions.email,
      name: productQuestions.name,
      status: productQuestions.status,
      question: productQuestions.question,
      answer: productQuestions.answer,
      productTitle: products.title,
      productSlug: products.slug,
    })
    .from(productQuestions)
    .innerJoin(products, eq(products.id, productQuestions.productId))
    .where(eq(productQuestions.id, id));
  return row ?? null;
}

/* ------------------------------------- Nach außen -------------------------------------- */

/** Frage als JSON – Webhooks, Claude-Werkzeuge */
export function questionJson(
  q: typeof productQuestions.$inferSelect,
  product: { title: string; slug: string },
) {
  return {
    id: q.id,
    status: q.status as QuestionStatus,
    question: q.question,
    name: q.name,
    display_name: reviewDisplayName(q.name),
    email: isAnonymized(q.email) ? null : q.email,
    product: { id: q.productId, title: product.title, slug: product.slug },
    answer: q.answer,
    answered_at: q.answeredAt?.toISOString() ?? null,
    created_at: (q.confirmedAt ?? q.createdAt).toISOString(),
  };
}

export type QuestionJson = ReturnType<typeof questionJson>;

/** Fragen als JSON (Claude): offene zuerst */
export async function listQuestionsJson(
  tx: Tx,
  filter: { status?: QuestionStatus; productId?: string; ids?: string[]; limit?: number } = {},
): Promise<QuestionJson[]> {
  const conditions: SQL[] = [
    filter.status
      ? eq(productQuestions.status, filter.status)
      : ne(productQuestions.status, "unconfirmed"),
  ];
  if (filter.productId) conditions.push(eq(productQuestions.productId, filter.productId));
  if (filter.ids) conditions.push(inArray(productQuestions.id, filter.ids));
  const rows = await tx
    .select({ q: productQuestions, title: products.title, slug: products.slug })
    .from(productQuestions)
    .innerJoin(products, eq(products.id, productQuestions.productId))
    .where(and(...conditions))
    .orderBy(sql`${productQuestions.status} = 'open' desc`, desc(productQuestions.createdAt))
    .limit(filter.limit ?? 50);
  return rows.map(({ q, title, slug }) => questionJson(q, { title, slug }));
}

async function enqueueQuestionEvent(
  tx: Tx,
  tenantId: string,
  type: "question.created" | "question.answered",
  id: string,
): Promise<void> {
  await enqueueEvent(tx, tenantId, type, async () => {
    const [question] = await listQuestionsJson(tx, { ids: [id], limit: 1 });
    return question ? { question } : null;
  });
}

/** „Kunde löschen“ (DSGVO): unbestätigte Fragen löschen, bestätigte anonymisieren */
export async function anonymizeQuestions(tx: Tx, email: string): Promise<number> {
  const sameEmail = sql`lower(${productQuestions.email}) = ${email.toLowerCase()}`;
  await tx
    .delete(productQuestions)
    .where(and(sameEmail, eq(productQuestions.status, "unconfirmed")));
  const rows = await tx
    .update(productQuestions)
    .set({
      name: "Ehemaliger Kunde",
      email: sql`${productQuestions.id}::text || ${ANONYMIZED_DOMAIN}`,
    })
    .where(sameEmail)
    .returning({ id: productQuestions.id });
  return rows.length;
}
