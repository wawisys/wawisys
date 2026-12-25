import {
  eq,
  finishJob,
  questionMailContext,
  reviewNoticeRecipient,
  schema,
  sql,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { db } from "../db";
import { env } from "../env";
import { sendMail } from "../mail";
import { shopUrl } from "../urls";
import { render } from "./order-mail";

/*
 * Mails zu Kundenfragen (Sprint R4): Bestätigungslink an den Fragenden, Hinweis an den Händler
 * nach der Bestätigung, Antwort an den Fragenden. Der Link steht nur im Job, solange die Mail
 * nicht raus ist – in der Datenbank liegt nur sein Hash. Feste Texte (keine Mailvorlagen).
 */

export async function sendQuestionMail(job: ClaimedJob): Promise<void> {
  const template = String(job.payload.template);
  const questionId = String(job.payload.questionId);
  const token = typeof job.payload.token === "string" ? job.payload.token : null;
  const { question, shop, company, merchant } = await withTenant(db, job.tenantId, async (tx) => ({
    question: await questionMailContext(tx, questionId),
    shop: (await tx.select().from(schema.shops).limit(1))[0],
    company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
    merchant: await reviewNoticeRecipient(tx),
  }));
  let sent = false;
  if (question && shop) {
    const base = shopUrl(shop.slug);
    const fromShop = { fromName: shop.name, replyTo: company?.email ?? undefined };
    if (template === "question_confirm" && token && question.status === "unconfirmed") {
      await sendMail({
        to: question.email,
        ...fromShop,
        subject: `Bitte bestätige deine Frage bei ${shop.name}`,
        ...render(
          "Frage bestätigen",
          [
            `Danke für deine Frage zu „${question.productTitle}“! Bitte bestätige mit dem Knopf, dass sie von dir stammt. Der Link gilt 7 Tage.`,
            "Hast du keine Frage gestellt, kannst du diese Mail einfach ignorieren – dann passiert nichts.",
          ],
          [],
          { label: "Frage bestätigen", url: `${base}/bewertungen/frage/${token}` },
        ),
      });
      sent = true;
    }
    if (template === "question_notice" && merchant && question.status === "open") {
      await sendMail({
        to: merchant,
        subject: `Neue Kundenfrage: ${question.productTitle}`,
        ...render(
          `Frage zu ${question.productTitle}`,
          [
            `${question.name} fragt:`,
            question.question,
            "Im Shop erscheint die Frage erst mit deiner Antwort. Die Antwort geht auch per Mail an die Person, die gefragt hat.",
          ],
          [],
          { label: "Jetzt antworten", url: `${env.APP_URL}/bewertungen/kundenfragen` },
        ),
      });
      sent = true;
    }
    if (template === "question_answer" && question.status === "answered" && question.answer) {
      await sendMail({
        to: question.email,
        ...fromShop,
        subject: `${shop.name} hat deine Frage beantwortet`,
        ...render(
          "Antwort auf deine Frage",
          [
            `Du hast zu „${question.productTitle}“ gefragt:`,
            question.question,
            `Antwort von ${shop.name}:`,
            question.answer,
          ],
          [],
          {
            label: "Zum Artikel",
            url: `${base}/produkt/${question.productSlug}?reiter=fragen#bewertungen`,
          },
        ),
      });
      sent = true;
    }
  }
  await withTenant(db, job.tenantId, async (tx) => {
    if (token)
      await tx
        .update(schema.jobs)
        .set({ payload: sql`${schema.jobs.payload} - 'token'` })
        .where(eq(schema.jobs.id, job.id));
    await finishJob(tx, job.id, {
      status: "done",
      result: sent ? { template } : { skipped: "nicht (mehr) zu senden" },
    });
  });
}
