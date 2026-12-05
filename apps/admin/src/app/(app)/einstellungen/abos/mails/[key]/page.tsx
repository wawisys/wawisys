import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  getMailTemplate,
  isMailTemplateKey,
  MAIL_TEMPLATES,
  placeholdersFor,
  withTenant,
} from "@wawisys/db";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { MailTemplateEditor } from "@/components/mail-template-editor";
import {
  previewMailAction,
  resetMailTemplateAction,
  saveMailTemplateAction,
  sendTestMailAction,
} from "../actions";

type Props = { params: Promise<{ key: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key } = await params;
  return { title: isMailTemplateKey(key) ? MAIL_TEMPLATES[key].label : "Abo-Mail" };
}

export default async function MailTemplatePage({ params }: Props) {
  const { tenant, session } = await requirePermission("subscriptions:write");
  const { key } = await params;
  if (!isMailTemplateKey(key)) notFound();
  const template = await withTenant(db, tenant.tenantId, (tx) => getMailTemplate(tx, key));
  return (
    <>
      <PageHeader title={MAIL_TEMPLATES[key].label} />
      <p className="mb-6 text-sm text-muted">{MAIL_TEMPLATES[key].when}</p>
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
          save: saveMailTemplateAction,
          reset: resetMailTemplateAction,
          preview: previewMailAction,
          test: sendTestMailAction,
        }}
      />
    </>
  );
}
