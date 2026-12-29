import type { Metadata } from "next";
import { listCategories, withTenant } from "@wawisys/db";
import { META_DESCRIPTION_MAX, META_TITLE_MAX } from "@wawisys/db/catalog";
import { Button, Card, Field, Input, Textarea } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { PreviewButton } from "@/components/preview-button";
import { previewLinkFor } from "@/lib/content-preview";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import {
  categoryMetaAction,
  deleteCategoryAction,
  membersOnlyCategoryAction,
  renameCategoryAction,
} from "./actions";
import { CreateCategoryForm } from "./create-category-form";

export const metadata: Metadata = { title: "Kategorien" };

export default async function CategoriesPage() {
  const { tenant } = await requirePermission("products:write");
  const { categories, preview } = await withTenant(db, tenant.tenantId, async (tx) => ({
    categories: await listCategories(tx),
    preview: await previewLinkFor(tx),
  }));
  return (
    <>
      <PageHeader title="Kategorien" />
      <div className="space-y-4">
        <Card>
          <CreateCategoryForm />
        </Card>
        {categories.length > 0 ? (
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {categories.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                  <form action={renameCategoryAction} className="flex flex-1 gap-2">
                    <input type="hidden" name="id" value={c.id} />
                    <Input
                      name="name"
                      defaultValue={c.name}
                      aria-label={`Name von ${c.name}`}
                      className="flex-1"
                    />
                    <Button type="submit" variant="secondary">
                      Umbenennen
                    </Button>
                  </form>
                  <form action={membersOnlyCategoryAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="membersOnly" value={c.membersOnly ? "0" : "1"} />
                    <Button
                      type="submit"
                      variant="ghost"
                      aria-pressed={c.membersOnly}
                      className={c.membersOnly ? "text-brand" : undefined}
                    >
                      {c.membersOnly ? "Nur für Mitglieder ✓" : "Nur für Mitglieder"}
                    </Button>
                  </form>
                  {preview ? (
                    <PreviewButton href={preview(`/kategorie/${c.slug}`)} label="Ansehen" />
                  ) : null}
                  <form action={deleteCategoryAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <ConfirmButton
                      variant="ghost"
                      className="text-danger"
                      question={`Kategorie „${c.name}“ löschen? Die Artikel bleiben erhalten.`}
                    >
                      Löschen
                    </ConfirmButton>
                  </form>
                  <details className="w-full">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted hover:text-brand">
                      Google-Titel und -Beschreibung
                      {c.metaTitle || c.metaDescription ? " ✓" : ""}
                    </summary>
                    <form action={categoryMetaAction} className="space-y-3 pb-2">
                      <input type="hidden" name="id" value={c.id} />
                      <Field
                        label="Google-Titel"
                        htmlFor={`meta-title-${c.id}`}
                        hint="Empfohlen bis 60 Zeichen. Leer = Name der Kategorie und des Shops."
                      >
                        <Input
                          id={`meta-title-${c.id}`}
                          name="metaTitle"
                          defaultValue={c.metaTitle}
                          maxLength={META_TITLE_MAX}
                          placeholder={c.name}
                        />
                      </Field>
                      <Field
                        label="Google-Beschreibung"
                        htmlFor={`meta-description-${c.id}`}
                        hint="Empfohlen bis 160 Zeichen."
                      >
                        <Textarea
                          id={`meta-description-${c.id}`}
                          name="metaDescription"
                          rows={3}
                          defaultValue={c.metaDescription}
                          maxLength={META_DESCRIPTION_MAX}
                        />
                      </Field>
                      <Button type="submit" variant="secondary">
                        Speichern
                      </Button>
                    </form>
                  </details>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <p className="text-sm text-muted">
          Gelöschte Kategorien entfernen keine Artikel – diese stehen danach ohne Kategorie da. „Nur
          für Mitglieder“ sperrt die Kategorie und alle Artikel darin im Shop für Kunden ohne
          laufende Mitgliedschaft.
        </p>
      </div>
    </>
  );
}
