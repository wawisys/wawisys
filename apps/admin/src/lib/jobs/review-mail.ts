import {
  applyMailTemplate,
  eq,
  finishJob,
  getMailTemplate,
  markReviewRequestSent,
  prepareReviewRequestMail,
  forgetReporterEmail,
  reportMailContext,
  reviewMailContext,
  reviewNoticeRecipient,
  reviewReplyContext,
  schema,
  sql,
  withTenant,
  type ClaimedJob,
  type MailParts,
  type MailTemplateText,
  type ReviewMailKey,
  type ReviewNotice,
  takeReviewNotices,
} from "@wawisys/db";
import { db } from "../db";
import { env } from "../env";
import { sendMail } from "../mail";
import { shopUrl } from "../urls";
import { render } from "./order-mail";

/*
 * Bewertungsmails (Phase R1–R3): Bestätigen, Bitte um Bewertung, Erinnerung, Antwort des Händlers
 * und der Hinweis an den Händler (sofort bzw. Tagesübersicht). Links stehen nur so
 * lange im Job bzw. in der Mail – in der Datenbank liegen nur ihre Hashes. Eigene Texte des
 * Händlers kommen über die Mailvorlagen dazu (Einstellungen → Bewertungen → Mails).
 */

type Shop = { name: string; slug: string };

/** Worum es geht: „zu „Schal““ bzw. bei einer Shopbewertung (R4) „zu deinem Einkauf bei …“ */
const about = (shop: Shop, productTitle: string | null) =>
  productTitle ? `zu „${productTitle}“` : `zu deinem Einkauf bei ${shop.name}`;

/** Platzhalter {artikel}: Titel bzw. bei Shopbewertungen „Einkauf“ */
const articleOf = (productTitle: string | null) => productTitle ?? "Einkauf";

/** „Schal“, „Schal und Mütze“, „Schal, Mütze und Handschuhe“ */
function listTitles(titles: string[]): string {
  if (titles.length <= 1) return titles[0] ?? "";
  return `${titles.slice(0, -1).join(", ")} und ${titles.at(-1)}`;
}

function confirmParts(
  shop: Shop,
  review: { name: string; productTitle: string | null },
  template: MailTemplateText | null,
): MailParts {
  return applyMailTemplate(
    {
      subject: `Bitte bestätige deine Bewertung bei ${shop.name}`,
      heading: "Bewertung bestätigen",
      paragraphs: [
        `Danke für deine Bewertung ${about(shop, review.productTitle)}! Bitte bestätige mit dem Knopf, dass sie von dir stammt. Der Link gilt 7 Tage.`,
        "Hast du keine Bewertung geschrieben, kannst du diese Mail einfach ignorieren – dann wird nichts veröffentlicht.",
      ],
    },
    template,
    { kunde: review.name, shop: shop.name, artikel: articleOf(review.productTitle) },
  );
}

function requestParts(
  shop: Shop,
  data: { name: string; orderNumber: number; products: string[]; step: 1 | 2 },
  template: MailTemplateText | null,
): MailParts {
  const artikel = listTitles(data.products);
  return applyMailTemplate(
    data.step === 1
      ? {
          subject: `Wie gefällt dir deine Bestellung bei ${shop.name}?`,
          heading: "Wie zufrieden bist du?",
          paragraphs: [
            `Du hast bei ${shop.name} bestellt (Bestellung ${data.orderNumber}). Wir würden uns freuen, wenn du uns sagst, wie dir ${data.products.length === 1 ? "der Artikel gefällt" : "die Artikel gefallen"} – das dauert nur eine Minute und hilft anderen beim Einkaufen.`,
            "Jede Bewertung zählt, auch eine kritische.",
          ],
        }
      : {
          subject: `Erinnerung: deine Bewertung bei ${shop.name}`,
          heading: "Magst du noch bewerten?",
          paragraphs: [
            `Vor ein paar Tagen haben wir dich um eine Bewertung deiner Bestellung ${data.orderNumber} gebeten. Falls du noch Zeit findest: Wir freuen uns über jede ehrliche Meinung.`,
            "Das ist die letzte Erinnerung – danach fragen wir zu dieser Bestellung nicht mehr.",
          ],
        },
    template,
    { kunde: data.name, shop: shop.name, bestellnummer: String(data.orderNumber), artikel },
  );
}

/** Fertige Mail für Anfrage oder Erinnerung: Artikel, Knopf, Abmeldelink */
function requestMail(shop: Shop, parts: MailParts, products: string[], token: string) {
  const base = shopUrl(shop.slug);
  return {
    subject: parts.subject,
    ...render(
      parts.heading,
      [
        ...parts.paragraphs,
        `Zu bewerten: ${listTitles(products)}. Auf derselben Seite kannst du auch uns als Shop bewerten – Service und Versand.`,
        `Keine Bitten um Bewertung mehr? Hier abmelden: ${base}/bewertungen/abmelden/${token}`,
      ],
      [],
      { label: "Jetzt bewerten", url: `${base}/bewerten/${token}` },
    ),
  };
}

async function shopData(tenantId: string, key: ReviewMailKey) {
  return withTenant(db, tenantId, async (tx) => ({
    shop: (await tx.select().from(schema.shops).limit(1))[0],
    company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
    template: await getMailTemplate(tx, key),
  }));
}

function replyParts(
  shop: Shop,
  review: { name: string; productTitle: string | null; reply: string },
  template: MailTemplateText | null,
): MailParts {
  return applyMailTemplate(
    {
      subject: `${shop.name} hat auf deine Bewertung geantwortet`,
      heading: "Antwort auf deine Bewertung",
      paragraphs: [
        `Danke noch einmal für deine Bewertung ${about(shop, review.productTitle)}. ${shop.name} hat öffentlich darauf geantwortet:`,
        review.reply,
      ],
    },
    template,
    { kunde: review.name, shop: shop.name, artikel: articleOf(review.productTitle) },
  );
}

const reviewLink = (shop: Shop, productSlug: string | null) => ({
  label: "Bewertung ansehen",
  url: productSlug
    ? `${shopUrl(shop.slug)}/produkt/${productSlug}#bewertungen`
    : `${shopUrl(shop.slug)}/bewertungen?art=shop`,
});

/** Titel im Hinweis an den Händler */
const noticeTitle = (productTitle: string | null) => productTitle ?? "Shopbewertung";

/** Mails zu Bewertungen – je nach Vorlage im Job */
export async function sendReviewMail(job: ClaimedJob): Promise<void> {
  switch (job.payload.template) {
    case "review_request":
      return sendReviewRequestMail(job);
    case "review_reply":
      return sendReplyMail(job);
    case "review_notice":
    case "review_digest":
      return sendMerchantNotice(job);
    case "review_report":
    case "review_report_decision":
      return sendReportMail(job);
  }
  return sendConfirmMail(job);
}

/** Bestätigungslink nach einer Bewertung über die Produktseite (R1) */
async function sendConfirmMail(job: ClaimedJob): Promise<void> {
  const { reviewId, token } = job.payload as { reviewId: string; token?: string };
  const review = await withTenant(db, job.tenantId, (tx) => reviewMailContext(tx, reviewId));
  const { shop, company, template } = await shopData(job.tenantId, "review_confirm");
  if (review && shop && token) {
    const parts = confirmParts(shop, review, template);
    await sendMail({
      to: review.email,
      fromName: shop.name,
      replyTo: company?.email ?? undefined,
      subject: parts.subject,
      ...render(parts.heading, parts.paragraphs, [], {
        label: "Bewertung bestätigen",
        url: `${shopUrl(shop.slug)}/bewertung/bestaetigen/${token}`,
      }),
    });
  }
  await withTenant(db, job.tenantId, async (tx) => {
    await tx
      .update(schema.jobs)
      .set({ payload: sql`${schema.jobs.payload} - 'token'` })
      .where(eq(schema.jobs.id, job.id));
    await finishJob(tx, job.id, {
      status: "done",
      result: review && token ? { template: "review_confirm" } : { skipped: "nicht mehr offen" },
    });
  });
}

/** Öffentliche Antwort des Händlers an die Person, die bewertet hat (R3) */
async function sendReplyMail(job: ClaimedJob): Promise<void> {
  const { reviewId } = job.payload as { reviewId: string };
  const review = await withTenant(db, job.tenantId, (tx) => reviewReplyContext(tx, reviewId));
  const { shop, company, template } = await shopData(job.tenantId, "review_reply");
  if (review && shop) {
    const parts = replyParts(shop, review, template);
    await sendMail({
      to: review.email,
      fromName: shop.name,
      replyTo: company?.email ?? undefined,
      subject: parts.subject,
      // Nur veröffentlichte Bewertungen sind im Shop zu sehen
      ...render(
        parts.heading,
        parts.paragraphs,
        [],
        review.status === "published" ? reviewLink(shop, review.productSlug) : undefined,
      ),
    });
  }
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, {
      status: "done",
      result: review ? { template: "review_reply" } : { skipped: "keine Antwort mehr" },
    }),
  );
}

const STARS = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);
const STATUS_LABEL: Record<string, string> = {
  pending: "zur Prüfung",
  published: "veröffentlicht",
  hidden: "verborgen",
};

/** Hinweis an den Händler: eine Bewertung (1–3 Sterne) sofort oder die Tagesübersicht (R3) */
async function sendMerchantNotice(job: ClaimedJob): Promise<void> {
  const reviewId = job.payload.template === "review_notice" ? String(job.payload.reviewId) : null;
  const { notices, to } = await withTenant(db, job.tenantId, async (tx) => ({
    notices: await takeReviewNotices(tx, reviewId),
    to: await reviewNoticeRecipient(tx),
  }));
  if (notices.length > 0 && to) {
    const pending = notices.some((n) => n.status === "pending");
    await sendMail({
      to,
      ...noticeMail(notices, reviewId !== null, pending),
    });
  }
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, {
      status: "done",
      result: { notices: notices.length, sent: notices.length > 0 && Boolean(to) },
    }),
  );
}

function noticeMail(notices: ReviewNotice[], single: boolean, pending: boolean) {
  const link = {
    label: "Im Admin ansehen",
    url: `${env.APP_URL}/bewertungen${pending ? "?status=pending" : ""}`,
  };
  if (single) {
    const n = notices[0]!;
    return {
      subject: `Neue Bewertung mit ${n.rating} ${n.rating === 1 ? "Stern" : "Sternen"}: ${noticeTitle(n.productTitle)}`,
      ...render(
        `${STARS(n.rating)} ${noticeTitle(n.productTitle)}`,
        [
          `${n.name} hat bewertet (${STATUS_LABEL[n.status] ?? n.status}).`,
          [n.title, n.body.length > 600 ? `${n.body.slice(0, 600).trimEnd()} …` : n.body]
            .filter(Boolean)
            .join("\n\n"),
          "Eine sachliche Antwort zeigt anderen Kunden, dass du dich kümmerst.",
        ],
        [],
        link,
      ),
    };
  }
  return {
    subject:
      notices.length === 1
        ? "1 neue Bewertung in deinem Shop"
        : `${notices.length} neue Bewertungen in deinem Shop`,
    ...render(
      "Neue Bewertungen",
      [pending ? "Einige warten auf deine Prüfung." : "Alle sind schon im Shop zu sehen."],
      notices.map((n) => [`${noticeTitle(n.productTitle)} – ${n.name}`, STARS(n.rating)]),
      link,
    ),
  };
}

/**
 * Meldung einer Bewertung (R3, DSA Art. 16): Hinweis an den Händler bzw. die Entscheidung an die
 * Person, die gemeldet hat – danach wird ihre Adresse gelöscht.
 */
async function sendReportMail(job: ClaimedJob): Promise<void> {
  const decision = job.payload.template === "review_report_decision";
  const reportId = String(job.payload.reportId);
  const { report, to, shop, company } = await withTenant(db, job.tenantId, async (tx) => ({
    report: await reportMailContext(tx, reportId),
    to: await reviewNoticeRecipient(tx),
    shop: (await tx.select().from(schema.shops).limit(1))[0],
    company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
  }));
  let sent = false;
  if (report && shop) {
    const review = `„${noticeTitle(report.productTitle)}“ von ${report.reviewName} (${STARS(report.reviewRating)})`;
    if (!decision && to && report.status === "open") {
      await sendMail({
        to,
        subject: `Bewertung gemeldet: ${noticeTitle(report.productTitle)}`,
        ...render(
          "Eine Bewertung wurde gemeldet",
          [
            `Bewertung: ${review}`,
            [report.reviewTitle, report.reviewBody].filter(Boolean).join("\n\n"),
            `Grund der Meldung: ${report.reason}${report.details ? `\n${report.details}` : ""}`,
            "Bitte entscheide zeitnah, ob die Bewertung bleibt oder verborgen wird – mit Begründung. Wer gemeldet und eine E-Mail angegeben hat, bekommt deine Entscheidung.",
          ],
          [],
          { label: "Meldung ansehen", url: `${env.APP_URL}/bewertungen?gemeldet=1` },
        ),
      });
      sent = true;
    }
    if (decision && report.email && report.status !== "open") {
      await sendMail({
        to: report.email,
        fromName: shop.name,
        replyTo: company?.email ?? undefined,
        subject: `Deine Meldung bei ${shop.name}`,
        ...render(
          "Wir haben deine Meldung geprüft",
          [
            `Danke für deine Meldung zur Bewertung ${review} (Grund: ${report.reason}).`,
            report.status === "hidden"
              ? `Entscheidung: Die Bewertung ist nicht mehr sichtbar. Grund: ${report.decision}`
              : `Entscheidung: Die Bewertung bleibt sichtbar. Begründung: ${report.decision}`,
            "Bist du mit der Entscheidung nicht einverstanden, antworte einfach auf diese Mail.",
          ],
          [],
        ),
      });
      sent = true;
    }
  }
  await withTenant(db, job.tenantId, async (tx) => {
    if (decision) await forgetReporterEmail(tx, reportId);
    await finishJob(tx, job.id, {
      status: "done",
      result: sent ? { template: job.payload.template } : { skipped: "nicht (mehr) zu senden" },
    });
  });
}

/** Bitte um Bewertung bzw. Erinnerung (R2) – vorher wird alles neu geprüft */
async function sendReviewRequestMail(job: ClaimedJob): Promise<void> {
  const { requestId, step } = job.payload as { requestId: string; step: 1 | 2 };
  const key = step === 1 ? "review_request" : "review_reminder";
  const mail = await withTenant(db, job.tenantId, (tx) =>
    prepareReviewRequestMail(tx, requestId, step),
  );
  const { shop, company, template } = await shopData(job.tenantId, key);
  if (mail && shop) {
    const titles = mail.products.map((p) => p.title);
    const parts = requestParts(
      shop,
      { name: mail.name, orderNumber: mail.orderNumber, products: titles, step },
      template,
    );
    await sendMail({
      to: mail.email,
      fromName: shop.name,
      replyTo: company?.email ?? undefined,
      ...requestMail(shop, parts, titles, mail.token),
    });
    await withTenant(db, job.tenantId, (tx) =>
      markReviewRequestSent(tx, job.tenantId, requestId, step),
    );
  }
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, {
      status: "done",
      result: mail ? { template: key } : { skipped: "nicht (mehr) zu senden" },
    }),
  );
}

export type ReviewMailPreview = { subject: string; html: string } | { error: string };

/** Vorschau und Testmail im Mail-Editor – mit Beispielwerten, gesendet nur mit `send` */
export async function previewReviewMail(
  tenantId: string,
  key: ReviewMailKey,
  template: MailTemplateText | null,
  send?: { to: string },
): Promise<ReviewMailPreview> {
  const { shop } = await shopData(tenantId, key);
  if (!shop) return { error: "Diese Firma hat noch keinen Shop." };
  const products = ["Kräutersalz", "Leinentasche"];
  let mail: { subject: string; html: string; text: string };
  if (key === "review_confirm") {
    const parts = confirmParts(
      shop,
      { name: "Erika Muster", productTitle: products[0]! },
      template,
    );
    mail = {
      subject: parts.subject,
      ...render(parts.heading, parts.paragraphs, [], {
        label: "Bewertung bestätigen",
        url: `${shopUrl(shop.slug)}/bewertung/bestaetigen/beispiel`,
      }),
    };
  } else if (key === "review_reply") {
    const parts = replyParts(
      shop,
      {
        name: "Erika Muster",
        productTitle: products[0]!,
        reply: "Danke für dein Feedback! Wir haben die Packungsgröße inzwischen angepasst.",
      },
      template,
    );
    mail = {
      subject: parts.subject,
      ...render(parts.heading, parts.paragraphs, [], reviewLink(shop, "beispiel")),
    };
  } else {
    const step = key === "review_request" ? 1 : 2;
    const parts = requestParts(
      shop,
      { name: "Erika Muster", orderNumber: 1042, products, step },
      template,
    );
    mail = requestMail(shop, parts, products, "beispiel");
  }
  if (send)
    await sendMail({
      to: send.to,
      fromName: shop.name,
      ...mail,
      subject: `[Test] ${mail.subject}`,
    });
  return { subject: mail.subject, html: mail.html };
}
