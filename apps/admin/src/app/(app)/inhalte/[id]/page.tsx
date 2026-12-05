import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getContentPage, withTenant } from "@wawisys/db";
import { PageHeader } from "@/components/page-header";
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
  const page = await withTenant(db, tenant.tenantId, (tx) => getContentPage(tx, id.data));
  if (!page) notFound();
  const saved = (await searchParams).gespeichert === "1";
  return (
    <>
      <PageHeader title={page.title} />
      <ContentForm page={page} notice={saved ? "Gespeichert." : undefined} />
    </>
  );
}
