import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/session";
import { ContentForm } from "../content-form";

export const metadata: Metadata = { title: "Neuer Content" };

type Props = { searchParams: Promise<{ art?: string }> };

export default async function NewContentPage({ searchParams }: Props) {
  await requirePermission("shop:design");
  const kind = (await searchParams).art === "beitrag" ? "post" : "page";
  return (
    <>
      <PageHeader title={kind === "post" ? "Beitrag erstellen" : "Seite anlegen"} />
      <ContentForm page={null} initialKind={kind} />
    </>
  );
}
