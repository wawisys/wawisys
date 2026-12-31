import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCategory, SEO_KIND_SLUGS, withTenant } from "@wawisys/db";
import { PageHeader } from "@/components/page-header";
import { PreviewButton } from "@/components/preview-button";
import { previewLinkFor } from "@/lib/content-preview";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { CategoryForm } from "../category-form";

/*
 * Eine Kategorie bearbeiten (Sprint Q11, Len 31.12.: „Eigene Kategorie-Seite“): Name, kurze
 * Einleitung unter der Überschrift und ausführlicher Text unter den Artikeln. SEO-Titel,
 * Meta-Beschreibung, Hauptkeyword und Fragen bleiben im SEO-Bereich.
 */

export const metadata: Metadata = { title: "Kategorie bearbeiten" };

export default async function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("products:write");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { category, preview } = await withTenant(db, tenant.tenantId, async (tx) => ({
    category: await getCategory(tx, id),
    preview: await previewLinkFor(tx),
  }));
  if (!category) notFound();
  return (
    <>
      <PageHeader title={category.name} />
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {preview ? (
            <PreviewButton href={preview(`/kategorie/${category.slug}`)} label="Im Shop ansehen" />
          ) : null}
          <Link
            href={`/seo/${SEO_KIND_SLUGS.category}/${category.id}`}
            className="inline-flex min-h-11 items-center px-2 underline"
          >
            SEO-Titel, Meta-Beschreibung und Fragen
          </Link>
        </div>
        <CategoryForm
          id={category.id}
          name={category.name}
          intro={category.intro}
          description={category.description}
        />
      </div>
    </>
  );
}
