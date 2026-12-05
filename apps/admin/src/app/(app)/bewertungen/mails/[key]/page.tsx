import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getMailTemplate,
  isReviewMailKey,
  placeholdersFor,
  REVIEW_MAIL_TEMPLATES,
  withTenant,
} from "@wawisys/db";
import { MailTemplateEditor } from "@/components/mail-template-editor";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import {
  previewReviewMailAction,
  resetReviewMailAction,
  saveReviewMailAction,
  sendReviewTestMailAction,
} from "../actions";

type Props = { params: Promise<{ key: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key } = await params;
  return { title: isReviewMailKey(key) ? REVIEW_MAIL_TEMPLATES[key].label : "Bewertungsmail" };
}

export default async function ReviewMailPage({ params }: Props) {
  const { tenant, session } = await requirePermission("reviews:write");
  const { key } = await params;
  if (!isReviewMailKey(key)) notFound();
  const template = await withTenant(db, tenant.tenantId, (tx) => getMailTemplate(tx, key));
  return (
    <>
      <Link
        href="/bewertungen/mails"
        className="mb-2 inline-flex min-h-11 items-center text-sm text-muted"
      >
        ← Bewertungsmails
      </Link>
      <PageHeader title={REVIEW_MAIL_TEMPLATES[key].label} />
      <p className="mb-6 text-sm text-muted">{REVIEW_MAIL_TEMPLATES[key].when}</p>
      <MailTemplateEditor
        mailKey={key}
        custom={Boolean(template)}
        initial={{
          subject: template?.subject ?? "",
          heading: template?.heading ?? "",
          intro: template?.intro ?? "",
          outro: template?.outro ?? "",
        }}
        email={session.user.email}
        placeholders={placeholdersFor(key)}
        actions={{
          save: saveReviewMailAction,
          reset: resetReviewMailAction,
          preview: previewReviewMailAction,
          test: sendReviewTestMailAction,
        }}
      />
    </>
  );
}
