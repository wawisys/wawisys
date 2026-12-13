import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getContentPage, withTenant } from "@wawisys/db";
import { contentPath } from "@wawisys/db/content";
import { PageHeader } from "@/components/page-header";
import { PreviewButton } from "@/components/preview-button";
import { previewLinkFor } from "@/lib/content-preview";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { ContentForm } from "../content-form";

export const metadata: Metadata = { title: "Seite bearbeiten" };

export default async function EditContentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ gespeichert?: string }>;
}) {
  const { tenant } = await requirePermission("shop:design");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const page = await getContentPage(tx, id.data);
    const link = page ? await previewLinkFor(tx) : null;
    return { page, preview: page && link ? link(contentPath(page.kind, page.slug)) : null };
  });
  const { page, preview } = data;
  if (!page) notFound();
  const saved = (await searchParams).gespeichert === "1";
  return (
    <>
      <PageHeader title={page.title}>
        {preview ? (
          <PreviewButton
            href={preview}
            label={page.status === "published" ? "Im Shop ansehen" : "Vorschau"}
          />
        ) : null}
      </PageHeader>
      <ContentForm page={page} notice={saved ? "Gespeichert." : undefined} />
    </>
  );
}
