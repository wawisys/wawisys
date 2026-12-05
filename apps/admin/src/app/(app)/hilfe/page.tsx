import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { helpSections } from "@/lib/help";
import { requireTenant } from "@/lib/session";
import { HelpBrowser } from "./help-browser";

export const metadata: Metadata = { title: "Hilfe" };

/* Hilfe (Phase N, N3): alle Funktionen gegliedert, mit Suche – für jede Rolle */
export default async function HelpPage() {
  await requireTenant();
  return (
    <>
      <PageHeader title="Hilfe" />
      <HelpBrowser sections={helpSections()} />
    </>
  );
}
